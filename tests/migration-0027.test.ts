import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "40000000-0000-0000-0000-000000000001";
const MANAGER = "40000000-0000-0000-0000-000000000002";
const VIEWER = "40000000-0000-0000-0000-000000000003";
const OUTSIDER = "40000000-0000-0000-0000-000000000004";
const ACC_1 = "40000000-0000-0000-0000-000000000011";
const ACC_2 = "40000000-0000-0000-0000-000000000012";

let db: PGlite;

async function asUser<T>(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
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
  for (const f of ["0001_init", "0006_publishing", "0015_fila_nota_interna", "0027_contas_testada_aquecida"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${VIEWER}'), ('${OUTSIDER}');
    insert into members(user_id,name,role) values
      ('${OWNER}','Dono','dono'),
      ('${MANAGER}','Gestor','gestor'),
      ('${VIEWER}','Viewer','visualizador');
    insert into ad_accounts(id,fb_account_id,name,status) values
      ('${ACC_1}','act_101','Conta Liberada','ativa'),
      ('${ACC_2}','act_102','Conta Restrita','ativa');
    insert into member_accounts(user_id,ad_account_id) values
      ('${MANAGER}','${ACC_1}'),
      ('${VIEWER}','${ACC_1}');
  `);
});

describe("0027 Tested/Warmed accounts and the Queue filter", () => {
  it("new ad_accounts columns start null and honor the note CHECK constraints", async () => {
    const [row] = await asUser<{ tested_at: string | null; tested_note: string | null; warmed_at: string | null; warmed_note: string | null }>(
      OWNER,
      "select tested_at, tested_note, warmed_at, warmed_note from ad_accounts where id = $1",
      [ACC_1],
    );
    expect(row).toEqual({ tested_at: null, tested_note: null, warmed_at: null, warmed_note: null });

    await expect(
      db.query("update ad_accounts set tested_note = '   ' where id = $1", [ACC_1]),
    ).rejects.toThrow();
    await expect(
      db.query("update ad_accounts set warmed_note = $1 where id = $2", ["x".repeat(281), ACC_1]),
    ).rejects.toThrow();

    await db.query(
      "update ad_accounts set tested_at = now(), tested_note = 'Setup validado', warmed_at = now(), warmed_note = 'Aquecida' where id = $1",
      [ACC_1],
    );
    const [after] = await asUser<{ tested_note: string | null; warmed_note: string | null }>(
      MANAGER,
      "select tested_note, warmed_note from ad_accounts where id = $1",
      [ACC_1],
    );
    expect(after).toEqual({ tested_note: "Setup validado", warmed_note: "Aquecida" });
  });

  it("ad_accounts RLS is preserved (viewer/manager cannot edit directly and an outsider cannot read)", async () => {
    expect(await asUser(OUTSIDER, "select id from ad_accounts")).toEqual([]);
    expect(await asUser(MANAGER, "select id from ad_accounts")).toEqual([{ id: ACC_1 }]);

    // RLS ad_accounts_write only allows is_dono() on direct updates; manager/viewer affect 0 rows
    expect(await asUser(VIEWER, "update ad_accounts set tested_note = 'x' where id = $1 returning id", [ACC_1])).toEqual([]);
    expect(await asUser(MANAGER, "update ad_accounts set tested_note = 'x' where id = $1 returning id", [ACC_1])).toEqual([]);
    expect(await asUser(OWNER, "update ad_accounts set tested_note = 'Atualizada pelo dono' where id = $1 returning id", [ACC_1])).toEqual([{ id: ACC_1 }]);

    await db.exec("set role anon;");
    await expect(db.query("select id from ad_accounts")).rejects.toThrow();
    await db.exec("reset role;");
  });

  it("bulk_jobs.is_warmup_test defaults to false and honors RLS", async () => {
    const [normal] = await asUser<{ id: string; is_warmup_test: boolean }>(
      MANAGER,
      "insert into bulk_jobs(name,created_by) values ('Lote normal',$1) returning id, is_warmup_test",
      [MANAGER],
    );
    expect(normal.is_warmup_test).toBe(false);

    const [warmup] = await asUser<{ id: string; is_warmup_test: boolean }>(
      MANAGER,
      "insert into bulk_jobs(name,created_by,is_warmup_test) values ('Lote teste',$1,true) returning id, is_warmup_test",
      [MANAGER],
    );
    expect(warmup.is_warmup_test).toBe(true);

    await expect(
      asUser(VIEWER, "insert into bulk_jobs(name,created_by,is_warmup_test) values ('Bloqueado',$1,true)", [VIEWER]),
    ).rejects.toThrow();

    expect(await asUser(OUTSIDER, "select id from bulk_jobs")).toEqual([]);
  });
});
