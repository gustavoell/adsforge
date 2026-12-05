import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "20000000-0000-0000-0000-000000000001";
const GESTOR = "20000000-0000-0000-0000-000000000002";
const OUTRO = "20000000-0000-0000-0000-000000000004";
const ESTRANHO = "20000000-0000-0000-0000-000000000003"; // tem login, mas não é membro
const H = (c: string) => c.repeat(64);
let db: PGlite;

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
  for (const f of ["0001_init", "0022_integracoes"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${OUTRO}'), ('${ESTRANHO}');
    insert into members(user_id,name,role) values ('${DONO}','d','dono'), ('${GESTOR}','g','gestor'), ('${OUTRO}','o','visualizador');
  `);
});

const nova = `insert into api_keys(name,key_hash,prefix) values ($1,$2,'afk_abcd') returning id`;

describe("0022 api_keys", () => {
  it("membro cria em seu nome; outro membro não vê; o dono vê mas não mexe na dos outros", async () => {
    const [{ id }] = await como<{ id: string }>(GESTOR, nova, ["Claude", H("a")]);
    expect(await como(GESTOR, "select name, user_id from api_keys")).toEqual([{ name: "Claude", user_id: GESTOR }]);
    expect(await como(OUTRO, "select name from api_keys")).toEqual([]);
    expect(await como(DONO, "select name from api_keys")).toEqual([{ name: "Claude" }]);
    expect(await como(DONO, "update api_keys set name = 'x' where id = $1 returning id", [id])).toEqual([]);
    expect(await como(OUTRO, "update api_keys set revoked_at = now() where id = $1 returning id", [id])).toEqual([]);
  });

  it("renomeia e revoga a sua; revogada não volta nem muda; hash e dono não se alteram; não apaga", async () => {
    const [{ id }] = await como<{ id: string }>(OUTRO, nova, ["Cursor", H("b")]);
    expect(await como(OUTRO, "update api_keys set name = 'Cursor 2' where id = $1 returning name", [id])).toEqual([{ name: "Cursor 2" }]);
    await expect(como(OUTRO, "update api_keys set key_hash = $2 where id = $1", [id, H("c")])).rejects.toThrow();
    await expect(como(OUTRO, "update api_keys set user_id = $2 where id = $1", [id, GESTOR])).rejects.toThrow();
    await expect(como(OUTRO, "delete from api_keys where id = $1", [id])).rejects.toThrow();
    expect(await como(OUTRO, "update api_keys set revoked_at = now() where id = $1 returning id", [id])).toEqual([{ id }]);
    expect(await como(OUTRO, "update api_keys set revoked_at = null where id = $1 returning id", [id])).toEqual([]);
  });

  it("não membro não cria; chave em nome de outro, já revogada, hash fora do formato ou nome vazio são recusados", async () => {
    await expect(como(ESTRANHO, nova, ["x", H("d")])).rejects.toThrow();
    await expect(como(GESTOR, `insert into api_keys(user_id,name,key_hash,prefix) values ($1,'x',$2,'afk_abcd')`, [DONO, H("e")])).rejects.toThrow();
    await expect(como(GESTOR, `insert into api_keys(name,key_hash,prefix,revoked_at) values ('x',$1,'afk_abcd',now())`, [H("f")])).rejects.toThrow();
    await expect(como(GESTOR, nova, ["x", "chave-em-claro"])).rejects.toThrow();
    await expect(como(GESTOR, nova, ["   ", H("1")])).rejects.toThrow();
    await expect(como(GESTOR, nova, ["repetida", H("a")])).rejects.toThrow(); // hash único
  });
});

describe("0022 api_key_activity", () => {
  it("só o servidor grava; o autor da chave e o dono leem; os outros não", async () => {
    const [{ id }] = await db.query<{ id: string }>(`select id from api_keys where user_id = $1`, [GESTOR]).then((r) => r.rows);
    await db.query(`insert into api_key_activity(key_id,tool,result) values ($1,'listar_contas','ok')`, [id]);
    expect(await como(GESTOR, "select tool, result from api_key_activity")).toEqual([{ tool: "listar_contas", result: "ok" }]);
    expect(await como(DONO, "select tool from api_key_activity")).toEqual([{ tool: "listar_contas" }]);
    expect(await como(OUTRO, "select tool from api_key_activity")).toEqual([]);
    await expect(como(GESTOR, `insert into api_key_activity(key_id,tool,result) values ($1,'x','ok')`, [id])).rejects.toThrow();
  });
});
