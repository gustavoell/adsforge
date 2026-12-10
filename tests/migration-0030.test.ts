import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "30000000-0000-0000-0000-000000000001";
const MANAGER = "30000000-0000-0000-0000-000000000002";
const H = (c: string) => c.repeat(64);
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
  await db.exec(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0022_integracoes.sql", "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}');
    insert into members(user_id,name,role) values ('${OWNER}','d','dono'), ('${MANAGER}','g','gestor');
    insert into api_keys(user_id,name,key_hash,prefix) values ('${MANAGER}','Antiga','${H("0")}','afk_abcd');
  `);
  await db.exec(readFileSync("supabase/migrations/0030_mcp_escrita.sql", "utf8"));
});

const newKey = (scopes: string) => `insert into api_keys(name,key_hash,prefix,scopes) values ('k',$1,'afk_abcd','${scopes}') returning scopes`;

describe("0030 api_keys.scopes", () => {
  it("existing keys and new keys without a scope get read only", async () => {
    expect((await db.query("select scopes from api_keys where name = 'Antiga'")).rows).toEqual([{ scopes: ["leitura"] }]);
    expect(await asUser(MANAGER, `insert into api_keys(name,key_hash,prefix) values ('k',$1,'afk_abcd') returning scopes`, [H("1")])).toEqual([{ scopes: ["leitura"] }]);
  });

  it("only the owner creates a key with write", async () => {
    expect(await asUser(OWNER, newKey("{leitura,escrita}"), [H("2")])).toEqual([{ scopes: ["leitura", "escrita"] }]);
    await expect(asUser(MANAGER, newKey("{leitura,escrita}"), [H("3")])).rejects.toThrow();
  });

  it("an unknown scope or one without read is rejected", async () => {
    await expect(asUser(OWNER, newKey("{leitura,admin}"), [H("4")])).rejects.toThrow();
    await expect(asUser(OWNER, newKey("{escrita}"), [H("5")])).rejects.toThrow();
  });

  // the scope does not change after creation: not even the owner upgrades the manager's key or their own
  it("nobody changes the scope from the browser client", async () => {
    await expect(asUser(MANAGER, "update api_keys set scopes = '{leitura,escrita}' where name = 'Antiga'")).rejects.toThrow();
    await expect(asUser(OWNER, "update api_keys set scopes = '{leitura}' where user_id = $1", [OWNER])).rejects.toThrow();
  });
});
