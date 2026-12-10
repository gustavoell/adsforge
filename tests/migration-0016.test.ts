import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const ACC = "10000000-0000-0000-0000-000000000001";
const EMPTY = "10000000-0000-0000-0000-000000000002";
const JOB = "30000000-0000-0000-0000-000000000001";
const OWNER = "20000000-0000-0000-0000-000000000001";
const MANAGER = "20000000-0000-0000-0000-000000000002";
let db: PGlite;

// runs the query as a logged-in user (authenticated RLS) and switches back to the superuser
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
  for (const f of ["0001_init", "0003_sync_uniques", "0004_media", "0005_worker", "0006_publishing", "0011_fila_lixeira", "0016_contas_gasto_setup_volume"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  // peak of 3 ads on 11/10 (SP time zone), 1 on 11/20; ad sets and failed ads do not count
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}');
    insert into members(user_id,name,role) values ('${OWNER}','d','dono'), ('${MANAGER}','g','gestor');
    insert into ad_accounts(id,fb_account_id,name) values ('${ACC}','act_1','A1'), ('${EMPTY}','act_2','A2');
    insert into bulk_jobs(id,name,status) values ('${JOB}','j','done');
    insert into bulk_items(job_id,ad_account_id,level,seq,name,status,started_at) values
      ('${JOB}','${ACC}','ad',1,'a','done','2026-11-10 12:00-03'),
      ('${JOB}','${ACC}','ad',2,'b','done','2026-11-10 13:00-03'),
      ('${JOB}','${ACC}','ad',3,'c','done','2026-11-10 23:30-03'),
      ('${JOB}','${ACC}','ad',4,'d','done','2026-11-20 09:00-03'),
      ('${JOB}','${ACC}','ad',5,'e','failed','2026-11-21 09:00-03'),
      ('${JOB}','${ACC}','adset',6,'f','done','2026-11-20 09:00-03'),
      ('${JOB}','${ACC}','adset',7,'g','done','2026-11-20 09:01-03');
  `);
});

type Vol = { pico: number; pico_dia: string | Date | null; ultimo_upload: string | Date | null };
const day = (d: string | Date | null) => (d instanceof Date ? d.toISOString().slice(0, 10) : d);

describe("0016", () => {
  it("new ad_accounts columns start empty and setup status only accepts known values", async () => {
    const r = (await db.query<Record<string, unknown>>(
      "select spend_today, spend_yesterday, spend_read_at, setup_status, setup_checked_at, setup_pages, setup_pixels, fb_business_id, bm_created_at from ad_accounts where id = $1", [ACC],
    )).rows[0];
    expect(Object.values(r).every((v) => v === null)).toBe(true);
    await db.query("update ad_accounts set setup_status = 'atencao', setup_checked_at = now(), setup_pages = 2, setup_pixels = 0, spend_today = 123, bm_created_at = '2026-08-08' where id = $1", [ACC]);
    await expect(db.query("update ad_accounts set setup_status = 'qualquer' where id = $1", [ACC])).rejects.toThrow();
    await expect(db.query("update ad_accounts set setup_pages = -1 where id = $1", [ACC])).rejects.toThrow();
  });

  it("account_volume: daily peak of published ads only, the peak day and the last upload", async () => {
    const [v] = (await db.query<Vol>("select * from account_volume($1)", [ACC])).rows;
    expect(v.pico).toBe(3);
    expect(day(v.pico_dia)).toBe("2026-11-10");
    expect(new Date(v.ultimo_upload as string).toISOString()).toBe("2026-11-20T12:00:00.000Z");
  });

  it("account_volume: an account without history returns one row with peak 0", async () => {
    const r = (await db.query<Vol>("select * from account_volume($1)", [EMPTY])).rows;
    expect(r).toEqual([{ pico: 0, pico_dia: null, ultimo_upload: null }]);
  });

  it("account_volume follows the caller's RLS: owner sees, manager without access to the account does not", async () => {
    expect((await asUser<Vol>(OWNER, "select * from account_volume($1)", [ACC]))[0].pico).toBe(3);
    expect((await asUser<Vol>(MANAGER, "select * from account_volume($1)", [ACC]))[0].pico).toBe(0);
    await db.query("insert into member_accounts(user_id, ad_account_id) values ($1, $2)", [MANAGER, ACC]);
    expect((await asUser<Vol>(MANAGER, "select * from account_volume($1)", [ACC]))[0].pico).toBe(3);
  });

  it("anon cannot execute account_volume; authenticated reads the new columns through RLS", async () => {
    await db.exec("set role anon");
    try {
      await expect(db.query("select * from account_volume($1)", [ACC])).rejects.toThrow();
    } finally {
      await db.exec("reset role");
    }
    const r = await asUser<{ setup_status: string }>(OWNER, "select setup_status from ad_accounts where id = $1", [ACC]);
    expect(r[0].setup_status).toBe("atencao");
  });
});
