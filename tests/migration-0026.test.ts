import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "40000000-0000-0000-0000-000000000001";
const MANAGER = "40000000-0000-0000-0000-000000000002";
const VIEWER = "40000000-0000-0000-0000-000000000003";
const OUTSIDER = "40000000-0000-0000-0000-000000000004";
const CONN_ID = "40000000-0000-0000-0000-000000000010";
const PAGE_1 = "40000000-0000-0000-0000-000000000011";
const PAGE_2 = "40000000-0000-0000-0000-000000000012";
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
  for (const f of ["0001_init", "0020_paginas_categoria", "0026_paginas_pools_blacklist"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${VIEWER}'), ('${OUTSIDER}');
    insert into members(user_id,name,role) values
      ('${OWNER}','d','dono'),
      ('${MANAGER}','g','gestor'),
      ('${VIEWER}','v','visualizador');
    insert into connections(id,kind,name,token_enc) values ('${CONN_ID}','profile','Perfil 1','tok');
    insert into pages(id,connection_id,fb_page_id,name) values
      ('${PAGE_1}','${CONN_ID}','1001','Pagina A'),
      ('${PAGE_2}','${CONN_ID}','1002','Pagina B');
  `);
});

describe("0026 pages: blacklist and pools", () => {
  it("adds blacklisted and blacklisted_at columns to pages with default false and role-restricted update", async () => {
    const initial = await asUser<{ id: string; blacklisted: boolean; blacklisted_at: string | null }>(
      VIEWER,
      "select id, blacklisted, blacklisted_at from pages order by fb_page_id",
    );
    expect(initial).toEqual([
      { id: PAGE_1, blacklisted: false, blacklisted_at: null },
      { id: PAGE_2, blacklisted: false, blacklisted_at: null },
    ]);

    // viewer cannot update the blacklist (RLS filters 0 rows)
    expect(
      await asUser(
        VIEWER,
        "update pages set blacklisted = true, blacklisted_at = now() where id = $1 returning id",
        [PAGE_1],
      ),
    ).toEqual([]);

    // outsider can neither read nor update
    expect(await asUser(OUTSIDER, "select id from pages")).toEqual([]);

    // manager updates the blacklist
    const updated = await asUser<{ id: string; blacklisted: boolean }>(
      MANAGER,
      "update pages set blacklisted = true, blacklisted_at = now() where id = $1 returning id, blacklisted",
      [PAGE_1],
    );
    expect(updated).toEqual([{ id: PAGE_1, blacklisted: true }]);

    // not even a manager can change protected columns such as name via authenticated
    await expect(asUser(MANAGER, "update pages set name = 'Hack' where id = $1", [PAGE_1])).rejects.toThrow();

    // restore for the following tests
    await asUser(OWNER, "update pages set blacklisted = false, blacklisted_at = null where id = $1", [PAGE_1]);
  });

  it("RLS on page_pools and page_pool_items: is_member() reads; owner/manager write; viewer and outsider blocked", async () => {
    const [{ id: poolId }] = await asUser<{ id: string }>(
      MANAGER,
      "insert into page_pools(name, description, created_by) values ('Pool Oferta', 'Principal', $1) returning id",
      [MANAGER],
    );

    await asUser(
      MANAGER,
      "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, 0), ($1, $3, 1)",
      [poolId, PAGE_1, PAGE_2],
    );

    // viewer reads both
    expect(await asUser(VIEWER, "select name from page_pools where id = $1", [poolId])).toEqual([
      { name: "Pool Oferta" },
    ]);
    expect(
      await asUser(VIEWER, "select page_id, position from page_pool_items where pool_id = $1 order by position", [
        poolId,
      ]),
    ).toEqual([
      { page_id: PAGE_1, position: 0 },
      { page_id: PAGE_2, position: 1 },
    ]);

    // outsider sees nothing and cannot insert
    expect(await asUser(OUTSIDER, "select id from page_pools")).toEqual([]);
    expect(await asUser(OUTSIDER, "select pool_id from page_pool_items")).toEqual([]);
    await expect(asUser(OUTSIDER, "insert into page_pools(name) values ('Intruso')")).rejects.toThrow();

    // viewer cannot create, edit or delete
    await expect(asUser(VIEWER, "insert into page_pools(name) values ('Bloqueado')")).rejects.toThrow();
    await expect(
      asUser(VIEWER, "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, 2)", [
        poolId,
        PAGE_1,
      ]),
    ).rejects.toThrow();
    expect(await asUser(VIEWER, "update page_pools set name = 'X' where id = $1 returning id", [poolId])).toEqual([]);
    expect(await asUser(VIEWER, "delete from page_pools where id = $1 returning id", [poolId])).toEqual([]);
    expect(await asUser(VIEWER, "delete from page_pool_items where pool_id = $1 returning page_id", [poolId])).toEqual(
      [],
    );

    // composite PK prevents duplicates in the same pool
    await expect(
      asUser(OWNER, "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, 5)", [poolId, PAGE_1]),
    ).rejects.toThrow();

    // check constraints reject an empty name and a negative position
    await expect(asUser(OWNER, "insert into page_pools(name) values ('   ')")).rejects.toThrow();
    await expect(
      asUser(OWNER, "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, -1)", [poolId, PAGE_1]),
    ).rejects.toThrow();

    // cascade on pool deletion removes the items
    await asUser(OWNER, "delete from page_pools where id = $1", [poolId]);
    expect(await asUser(OWNER, "select pool_id from page_pool_items where pool_id = $1", [poolId])).toEqual([]);
  });
});
