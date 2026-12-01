import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "20000000-0000-0000-0000-000000000001";
const GESTOR = "20000000-0000-0000-0000-000000000002";
const OUTRO = "20000000-0000-0000-0000-000000000004";
const ESTRANHO = "20000000-0000-0000-0000-000000000003"; // tem login, mas não é membro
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
  for (const f of ["0001_init", "0019_relatorios"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${OUTRO}'), ('${ESTRANHO}');
    insert into members(user_id,name,role) values ('${DONO}','d','dono'), ('${GESTOR}','g','gestor'), ('${OUTRO}','o','gestor');
  `);
});

const novo = `insert into relatorios(nome,tipo,desde,ate) values ($1,'mensal','2026-11-01','2026-11-30') returning id`;

describe("0019 relatorios", () => {
  it("membro cria em seu nome; outro membro não vê; o dono vê e apaga", async () => {
    const [{ id }] = await como<{ id: string }>(GESTOR, novo, ["Novembro"]);
    expect(await como(GESTOR, "select nome from relatorios")).toEqual([{ nome: "Novembro" }]);
    expect(await como(OUTRO, "select nome from relatorios")).toEqual([]);
    expect(await como(DONO, "select nome from relatorios")).toEqual([{ nome: "Novembro" }]);
    expect(await como(OUTRO, "delete from relatorios where id = $1 returning id", [id])).toEqual([]);
    expect(await como(DONO, "delete from relatorios where id = $1 returning id", [id])).toEqual([{ id }]);
  });
  it("não membro não grava; período acima de 92 dias e nome vazio são recusados", async () => {
    await expect(como(ESTRANHO, novo, ["x"])).rejects.toThrow();
    await expect(como(GESTOR, `insert into relatorios(nome,tipo,desde,ate) values ('x','personalizado','2026-01-01','2026-06-01')`)).rejects.toThrow();
    await expect(como(GESTOR, novo, ["   "])).rejects.toThrow();
  });
});
