import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const MEMBER = "20000000-0000-0000-0000-000000000001";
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
  for (const f of ["0001_init", "0003_sync_uniques", "0020_paginas_categoria"]) await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${MEMBER}'), ('${STRANGER}');
    insert into members(user_id,name,role) values ('${MEMBER}','m','gestor');
    insert into connections(id,kind,name,token_enc) values ('30000000-0000-0000-0000-000000000001','profile','P','x');
    insert into pages(connection_id,fb_page_id,name,category) values ('30000000-0000-0000-0000-000000000001','1','Loja','Shopping & Retail'), ('30000000-0000-0000-0000-000000000001','2','Sem','');
  `);
});

describe("0020 pages.category", () => {
  it("member reads the category; non-member sees no pages", async () => {
    expect(await asUser(MEMBER, "select name, category from pages order by fb_page_id")).toEqual([
      { name: "Loja", category: "Shopping & Retail" }, { name: "Sem", category: "" },
    ]);
    expect(await asUser(STRANGER, "select category from pages")).toEqual([]);
  });
  it("runs again without error (if not exists)", async () => {
    await db.exec(readFileSync("supabase/migrations/0020_paginas_categoria.sql", "utf8"));
  });
});
