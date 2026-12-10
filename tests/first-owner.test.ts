import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const U1 = "00000000-0000-0000-0000-0000000000a1";
const U2 = "00000000-0000-0000-0000-0000000000a2";
let db: PGlite;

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
  await db.exec(readFileSync("supabase/migrations/0002_first_dono.sql", "utf8"));
  await db.exec(`insert into auth.users values ('${U1}','a@x'),('${U2}','b@x')`);
});

describe("claim_first_dono", () => {
  it("authenticated cannot call it", async () => {
    await db.exec("set role authenticated");
    try {
      await expect(db.query(`select claim_first_dono('${U1}','x')`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });
  it("the first becomes owner, the second does not", async () => {
    const a = await db.query<{ ok: boolean }>(`select claim_first_dono('${U1}','Um') as ok`);
    const b = await db.query<{ ok: boolean }>(`select claim_first_dono('${U2}','Dois') as ok`);
    expect(a.rows[0].ok).toBe(true);
    expect(b.rows[0].ok).toBe(false);
    const m = await db.query("select user_id, role from members");
    expect(m.rows).toEqual([{ user_id: U1, role: "dono" }]);
  });
});
