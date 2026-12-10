import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "20000000-0000-0000-0000-000000000001";
const MANAGER = "20000000-0000-0000-0000-000000000002";
const OTHER = "20000000-0000-0000-0000-000000000004";
const STRANGER = "20000000-0000-0000-0000-000000000003"; // has a login but is not a member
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
  for (const f of ["0001_init", "0019_relatorios"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${OTHER}'), ('${STRANGER}');
    insert into members(user_id,name,role) values ('${OWNER}','d','dono'), ('${MANAGER}','g','gestor'), ('${OTHER}','o','gestor');
  `);
});

const insertReport = `insert into relatorios(nome,tipo,desde,ate) values ($1,'mensal','2026-11-01','2026-11-30') returning id`;

describe("0019 relatorios", () => {
  it("member creates in their own name; another member cannot see it; the owner sees and deletes it", async () => {
    const [{ id }] = await asUser<{ id: string }>(MANAGER, insertReport, ["Novembro"]);
    expect(await asUser(MANAGER, "select nome from relatorios")).toEqual([{ nome: "Novembro" }]);
    expect(await asUser(OTHER, "select nome from relatorios")).toEqual([]);
    expect(await asUser(OWNER, "select nome from relatorios")).toEqual([{ nome: "Novembro" }]);
    expect(await asUser(OTHER, "delete from relatorios where id = $1 returning id", [id])).toEqual([]);
    expect(await asUser(OWNER, "delete from relatorios where id = $1 returning id", [id])).toEqual([{ id }]);
  });
  it("non-member cannot write; period over 92 days and empty name are rejected", async () => {
    await expect(asUser(STRANGER, insertReport, ["x"])).rejects.toThrow();
    await expect(asUser(MANAGER, `insert into relatorios(nome,tipo,desde,ate) values ('x','personalizado','2026-01-01','2026-06-01')`)).rejects.toThrow();
    await expect(asUser(MANAGER, insertReport, ["   "])).rejects.toThrow();
  });
});
