import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "20000000-0000-0000-0000-000000000001";
const GESTOR = "20000000-0000-0000-0000-000000000002";
const ESTRANHO = "20000000-0000-0000-0000-000000000003"; // tem login, mas não é membro
const IMG = "40000000-0000-0000-0000-000000000001";
let db: PGlite;

// roda a consulta como um usuário logado (RLS de authenticated) e volta ao superusuário
async function como<T>(uid: string, sql: string, params: unknown[] = []) {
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
  for (const f of ["0001_init", "0017_preferencias_membro"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${ESTRANHO}');
    insert into members(user_id,name,role) values ('${DONO}','d','dono'), ('${GESTOR}','g','visualizador');
    insert into media(id,name,kind,storage_path,status) values ('${IMG}','a.png','image','x/a.png','ready');
  `);
});

const salvar = `insert into member_settings(user_id, currency, timezone, catalog_image_id) values ($1, $2, $3, $4)
  on conflict (user_id) do update set currency = excluded.currency, timezone = excluded.timezone,
  catalog_image_id = excluded.catalog_image_id, updated_at = now() returning currency, timezone`;

describe("0017 member_settings", () => {
  it("qualquer membro (até visualizador) grava e regrava a própria linha", async () => {
    expect(await como(GESTOR, salvar, [GESTOR, "USD", "America/New_York", IMG])).toEqual([{ currency: "USD", timezone: "America/New_York" }]);
    expect(await como(GESTOR, salvar, [GESTOR, "BRL", "America/Sao_Paulo", null])).toEqual([{ currency: "BRL", timezone: "America/Sao_Paulo" }]);
  });

  it("ninguém lê nem grava a linha de outro, nem o dono", async () => {
    expect(await como(DONO, "select * from member_settings where user_id = $1", [GESTOR])).toEqual([]);
    await expect(como(DONO, salvar, [GESTOR, "EUR", null, null])).rejects.toThrow();
    expect((await db.query<{ currency: string }>("select currency from member_settings where user_id = $1", [GESTOR])).rows[0].currency).toBe("BRL");
  });

  it("login que não é membro não grava", async () => {
    await expect(como(ESTRANHO, salvar, [ESTRANHO, "BRL", null, null])).rejects.toThrow();
  });

  it("anon não acessa", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from member_settings")).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
  });

  it("recusa moeda fora da lista e fuso desconhecido; colunas null são aceitas", async () => {
    await expect(como(DONO, salvar, [DONO, "GBP", null, null])).rejects.toThrow();
    await expect(como(DONO, salvar, [DONO, null, "Lua/Base_Alfa", null])).rejects.toThrow();
    await expect(como(DONO, salvar, [DONO, null, "", null])).rejects.toThrow();
    expect(await como(DONO, salvar, [DONO, null, null, null])).toEqual([{ currency: null, timezone: null }]);
  });

  it("apagar a mídia limpa a imagem padrão; remover o membro apaga a linha", async () => {
    await como(DONO, salvar, [DONO, "EUR", "Europe/Lisbon", IMG]);
    await db.query("delete from media where id = $1", [IMG]);
    const r = (await db.query<{ catalog_image_id: string | null; currency: string }>("select catalog_image_id, currency from member_settings where user_id = $1", [DONO])).rows[0];
    expect(r).toEqual({ catalog_image_id: null, currency: "EUR" });
    await db.query("delete from members where user_id = $1", [GESTOR]);
    expect((await db.query("select 1 from member_settings where user_id = $1", [GESTOR])).rows).toEqual([]);
  });
});
