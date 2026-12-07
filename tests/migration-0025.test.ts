import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "20000000-0000-0000-0000-000000000001";
const GESTOR = "20000000-0000-0000-0000-000000000002";
const VIS = "20000000-0000-0000-0000-000000000003";
const ESTRANHO = "20000000-0000-0000-0000-000000000004";

const CONN_APP = "30000000-0000-0000-0000-000000000001";
const CONN_PROF = "30000000-0000-0000-0000-000000000002";

let db: PGlite;

async function como<T>(role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) {
  await db.exec(
    uid
      ? `set role ${role}; select set_config('request.jwt.claim.sub', '${uid}', false);`
      : `set role ${role}; select set_config('request.jwt.claim.sub', '', false);`,
  );
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create role authenticated; create role anon; create role service_role;
    grant usage on schema auth to authenticated, anon, service_role;
    grant usage on schema public to authenticated, anon, service_role;
    alter default privileges in schema public grant all on tables to authenticated, anon, service_role;
  `);
  for (const f of ["0001_init", "0009_app_connections"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${VIS}'), ('${ESTRANHO}');
    insert into members(user_id,name,role) values ('${DONO}','Dono','dono'), ('${GESTOR}','Gestor','gestor'), ('${VIS}','Vis','visualizador');
    insert into connections(id,kind,name,token_enc,app_id,app_secret_enc,status,last_error) values
      ('${CONN_APP}','app','BM Principal','tok_enc_1','1234567890','sec_enc_1','ok',null),
      ('${CONN_PROF}','profile','Perfil OAuth','tok_enc_2',null,null,'expired','Token vencido');
  `);
  await db.exec(readFileSync("supabase/migrations/0025_connection_apps.sql", "utf8"));
});

describe("0025 connection_apps (backfill, RLS e constraints)", () => {
  it("faz backfill das conexões existentes preservando app_id, segredos cifrados, status e is_default", async () => {
    const rows = await db
      .query<{
        connection_id: string;
        label: string;
        app_id: string | null;
        app_secret_enc: string | null;
        token_enc: string;
        is_default: boolean;
        active: boolean;
        status: string;
        last_error: string | null;
      }>("select connection_id, label, app_id, app_secret_enc, token_enc, is_default, active, status, last_error from connection_apps order by label")
      .then((r) => r.rows);

    expect(rows).toHaveLength(2);
    expect(rows).toEqual([
      {
        connection_id: CONN_APP,
        label: "BM Principal - APP 1",
        app_id: "1234567890",
        app_secret_enc: "sec_enc_1",
        token_enc: "tok_enc_1",
        is_default: true,
        active: true,
        status: "ok",
        last_error: null,
      },
      {
        connection_id: CONN_PROF,
        label: "Perfil OAuth - APP 1",
        app_id: null,
        app_secret_enc: null,
        token_enc: "tok_enc_2",
        is_default: true,
        active: true,
        status: "expired",
        last_error: "Token vencido",
      },
    ]);
  });

  it("RLS + grants: somente dono lê colunas não-secretas; segredos e escritas diretas bloqueados", async () => {
    const donoRows = await como<{ connection_id: string; label: string; app_id: string | null; is_default: boolean }>(
      "authenticated",
      DONO,
      "select connection_id, label, app_id, is_default, active, status, last_error, last_used_at, created_at from connection_apps order by label",
    );
    expect(donoRows).toHaveLength(2);

    // Gestor, visualizador, estranho e anon não leem nada
    expect(await como("authenticated", GESTOR, "select id from connection_apps")).toEqual([]);
    expect(await como("authenticated", VIS, "select id from connection_apps")).toEqual([]);
    expect(await como("authenticated", ESTRANHO, "select id from connection_apps")).toEqual([]);
    await expect(como("anon", null, "select id from connection_apps")).rejects.toThrow(/permission denied/);

    // Colunas secretas não são selecionáveis nem pelo dono via authenticated
    await expect(como("authenticated", DONO, "select token_enc from connection_apps")).rejects.toThrow(/permission denied/);
    await expect(como("authenticated", DONO, "select app_secret_enc from connection_apps")).rejects.toThrow(/permission denied/);
    await expect(como("authenticated", DONO, "select * from connection_apps")).rejects.toThrow(/permission denied/);

    // Escrita direta por authenticated é bloqueada
    await expect(
      como("authenticated", DONO, "insert into connection_apps(connection_id,label,token_enc) values ($1,'X','t')", [CONN_APP]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      como("authenticated", DONO, "update connection_apps set label = 'Hack' where connection_id = $1", [CONN_APP]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      como("authenticated", DONO, "delete from connection_apps where connection_id = $1", [CONN_APP]),
    ).rejects.toThrow(/permission denied/);
  });

  it("valida constraints (um padrão por conexão, label, status) e on delete cascade", async () => {
    // Segundo app não-padrão é aceito
    const [{ id: app2 }] = await db
      .query<{ id: string }>(
        `insert into connection_apps(connection_id,label,app_id,app_secret_enc,token_enc,is_default)
         values ($1,'BM Principal - APP 2','999888777','sec_2','tok_2',false) returning id`,
        [CONN_APP],
      )
      .then((r) => r.rows);
    expect(app2).toBeTruthy();

    // Segundo is_default = true na mesma conexão é recusado
    await expect(
      db.query(
        `insert into connection_apps(connection_id,label,app_id,token_enc,is_default)
         values ($1,'Duplicado','555666777','tok_3',true)`,
        [CONN_APP],
      ),
    ).rejects.toThrow();

    // Status inválido e label vazio são recusados
    await expect(
      db.query(
        `insert into connection_apps(connection_id,label,token_enc,status) values ($1,'Ok','t','unknown')`,
        [CONN_APP],
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        `insert into connection_apps(connection_id,label,token_enc) values ($1,'   ','t')`,
        [CONN_APP],
      ),
    ).rejects.toThrow();

    // Cascade ao apagar conexão
    await db.query("delete from connections where id = $1", [CONN_PROF]);
    const rest = await db
      .query<{ id: string }>("select id from connection_apps where connection_id = $1", [CONN_PROF])
      .then((r) => r.rows);
    expect(rest).toEqual([]);
  });
});
