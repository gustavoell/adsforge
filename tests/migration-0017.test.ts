import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "20000000-0000-0000-0000-000000000001";
const MANAGER = "20000000-0000-0000-0000-000000000002";
const STRANGER = "20000000-0000-0000-0000-000000000003"; // has a login, but isn't a member
const IMG = "40000000-0000-0000-0000-000000000001";
let db: PGlite;

// runs the query as a logged-in user (authenticated RLS) and goes back to the superuser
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
  for (const f of ["0001_init", "0017_preferencias_membro"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${STRANGER}');
    insert into members(user_id,name,role) values ('${OWNER}','d','dono'), ('${MANAGER}','g','visualizador');
    insert into media(id,name,kind,storage_path,status) values ('${IMG}','a.png','image','x/a.png','ready');
  `);
});

const upsert = `insert into member_settings(user_id, currency, timezone, catalog_image_id) values ($1, $2, $3, $4)
  on conflict (user_id) do update set currency = excluded.currency, timezone = excluded.timezone,
  catalog_image_id = excluded.catalog_image_id, updated_at = now() returning currency, timezone`;

describe("0017 member_settings", () => {
  it("any member (even a viewer) writes and rewrites their own row", async () => {
    expect(await asUser(MANAGER, upsert, [MANAGER, "USD", "America/New_York", IMG])).toEqual([{ currency: "USD", timezone: "America/New_York" }]);
    expect(await asUser(MANAGER, upsert, [MANAGER, "BRL", "America/Sao_Paulo", null])).toEqual([{ currency: "BRL", timezone: "America/Sao_Paulo" }]);
  });

  it("nobody reads or writes someone else's row, not even the owner", async () => {
    expect(await asUser(OWNER, "select * from member_settings where user_id = $1", [MANAGER])).toEqual([]);
    await expect(asUser(OWNER, upsert, [MANAGER, "EUR", null, null])).rejects.toThrow();
    expect((await db.query<{ currency: string }>("select currency from member_settings where user_id = $1", [MANAGER])).rows[0].currency).toBe("BRL");
  });

  it("a login that isn't a member can't write", async () => {
    await expect(asUser(STRANGER, upsert, [STRANGER, "BRL", null, null])).rejects.toThrow();
  });

  it("anon has no access", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from member_settings")).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
  });

  it("rejects a currency outside the list and an unknown timezone; null columns are accepted", async () => {
    await expect(asUser(OWNER, upsert, [OWNER, "GBP", null, null])).rejects.toThrow();
    await expect(asUser(OWNER, upsert, [OWNER, null, "Lua/Base_Alfa", null])).rejects.toThrow();
    await expect(asUser(OWNER, upsert, [OWNER, null, "", null])).rejects.toThrow();
    expect(await asUser(OWNER, upsert, [OWNER, null, null, null])).toEqual([{ currency: null, timezone: null }]);
  });

  it("deleting the media clears the default image; removing the member deletes the row", async () => {
    await asUser(OWNER, upsert, [OWNER, "EUR", "Europe/Lisbon", IMG]);
    await db.query("delete from media where id = $1", [IMG]);
    const r = (await db.query<{ catalog_image_id: string | null; currency: string }>("select catalog_image_id, currency from member_settings where user_id = $1", [OWNER])).rows[0];
    expect(r).toEqual({ catalog_image_id: null, currency: "EUR" });
    await db.query("delete from members where user_id = $1", [MANAGER]);
    expect((await db.query("select 1 from member_settings where user_id = $1", [MANAGER])).rows).toEqual([]);
  });
});
