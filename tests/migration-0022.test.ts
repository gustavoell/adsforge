import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "20000000-0000-0000-0000-000000000001";
const MANAGER = "20000000-0000-0000-0000-000000000002";
const VIEWER = "20000000-0000-0000-0000-000000000004";
const OUTSIDER = "20000000-0000-0000-0000-000000000003"; // has a login but is not a member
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
  for (const f of ["0001_init", "0022_integracoes"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${VIEWER}'), ('${OUTSIDER}');
    insert into members(user_id,name,role) values ('${OWNER}','d','dono'), ('${MANAGER}','g','gestor'), ('${VIEWER}','o','visualizador');
  `);
});

const newKey = `insert into api_keys(name,key_hash,prefix) values ($1,$2,'afk_abcd') returning id`;

describe("0022 api_keys", () => {
  it("a member creates in their own name; another member cannot see it; the owner sees it but cannot change others' keys", async () => {
    const [{ id }] = await asUser<{ id: string }>(MANAGER, newKey, ["Claude", H("a")]);
    expect(await asUser(MANAGER, "select name, user_id from api_keys")).toEqual([{ name: "Claude", user_id: MANAGER }]);
    expect(await asUser(VIEWER, "select name from api_keys")).toEqual([]);
    expect(await asUser(OWNER, "select name from api_keys")).toEqual([{ name: "Claude" }]);
    expect(await asUser(OWNER, "update api_keys set name = 'x' where id = $1 returning id", [id])).toEqual([]);
    expect(await asUser(VIEWER, "update api_keys set revoked_at = now() where id = $1 returning id", [id])).toEqual([]);
  });

  it("renames and revokes their own; a revoked key cannot be restored or changed; hash and owner are immutable; no deletes", async () => {
    const [{ id }] = await asUser<{ id: string }>(VIEWER, newKey, ["Cursor", H("b")]);
    expect(await asUser(VIEWER, "update api_keys set name = 'Cursor 2' where id = $1 returning name", [id])).toEqual([{ name: "Cursor 2" }]);
    await expect(asUser(VIEWER, "update api_keys set key_hash = $2 where id = $1", [id, H("c")])).rejects.toThrow();
    await expect(asUser(VIEWER, "update api_keys set user_id = $2 where id = $1", [id, MANAGER])).rejects.toThrow();
    await expect(asUser(VIEWER, "delete from api_keys where id = $1", [id])).rejects.toThrow();
    expect(await asUser(VIEWER, "update api_keys set revoked_at = now() where id = $1 returning id", [id])).toEqual([{ id }]);
    expect(await asUser(VIEWER, "update api_keys set revoked_at = null where id = $1 returning id", [id])).toEqual([]);
  });

  it("non-members cannot create; keys on behalf of someone else, already revoked, malformed hash or empty name are refused", async () => {
    await expect(asUser(OUTSIDER, newKey, ["x", H("d")])).rejects.toThrow();
    await expect(asUser(MANAGER, `insert into api_keys(user_id,name,key_hash,prefix) values ($1,'x',$2,'afk_abcd')`, [OWNER, H("e")])).rejects.toThrow();
    await expect(asUser(MANAGER, `insert into api_keys(name,key_hash,prefix,revoked_at) values ('x',$1,'afk_abcd',now())`, [H("f")])).rejects.toThrow();
    await expect(asUser(MANAGER, newKey, ["x", "chave-em-claro"])).rejects.toThrow();
    await expect(asUser(MANAGER, newKey, ["   ", H("1")])).rejects.toThrow();
    await expect(asUser(MANAGER, newKey, ["repetida", H("a")])).rejects.toThrow(); // unique hash
  });
});

describe("0022 api_key_activity", () => {
  it("only the server writes; the key author and the owner read; others do not", async () => {
    const [{ id }] = await db.query<{ id: string }>(`select id from api_keys where user_id = $1`, [MANAGER]).then((r) => r.rows);
    await db.query(`insert into api_key_activity(key_id,tool,result) values ($1,'listar_contas','ok')`, [id]);
    expect(await asUser(MANAGER, "select tool, result from api_key_activity")).toEqual([{ tool: "listar_contas", result: "ok" }]);
    expect(await asUser(OWNER, "select tool from api_key_activity")).toEqual([{ tool: "listar_contas" }]);
    expect(await asUser(VIEWER, "select tool from api_key_activity")).toEqual([]);
    await expect(asUser(MANAGER, `insert into api_key_activity(key_id,tool,result) values ($1,'x','ok')`, [id])).rejects.toThrow();
  });
});
