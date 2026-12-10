import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const ACC1 = "10000000-0000-0000-0000-000000000001";
const ACC2 = "10000000-0000-0000-0000-000000000002";
const J1 = "30000000-0000-0000-0000-000000000001";
const J2 = "30000000-0000-0000-0000-000000000002";
const J3 = "30000000-0000-0000-0000-000000000003";
const id = (n: number) => `40000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
let db: PGlite;

const claim = async (exclude: string[] = []) =>
  (await db.query<{ id: string; status: string; needs_check: boolean; claim_token: string }>(`select * from claim_bulk_item($1::uuid[])`, [exclude])).rows[0] ?? null;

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
  for (const f of ["0001_init", "0003_sync_uniques", "0004_media", "0005_worker", "0006_publishing", "0011_fila_lixeira"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into ad_accounts(id,fb_account_id,name) values ('${ACC1}','act_1','A1'),('${ACC2}','act_2','A2');
    insert into bulk_jobs(id,name,status,created_at) values
      ('${J1}','j1','queued', now() - interval '1 hour'), ('${J2}','j2','canceled', now() - interval '2 hour'),
      ('${J3}','j3','publishing', now() - interval '3 hour');
    insert into bulk_items(id,job_id,ad_account_id,level,parent_id,seq,name) values
      ('${id(1)}','${J1}','${ACC1}','campaign',null,1,'c'),
      ('${id(2)}','${J1}','${ACC1}','adset','${id(1)}',2,'s'),
      ('${id(3)}','${J1}','${ACC2}','campaign',null,3,'c2'),
      ('${id(9)}','${J2}','${ACC1}','campaign',null,1,'cancelado'),
      ('${id(8)}','${J3}','${ACC2}','campaign',null,0,'publicando');
  `);
});

describe("claim_bulk_item", () => {
  it("authenticated cannot call it", async () => {
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select * from claim_bulk_item('{}')")).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });

  it("claims in order, never the same twice, skips children of a parent not done and canceled jobs", async () => {
    const a = await claim();
    expect(a).toMatchObject({ id: id(1), status: "running", needs_check: false, claim_token: expect.any(String) });
    const b = await claim();
    expect(b?.id).toBe(id(3)); // id(2) waits for its parent
    expect(await claim()).toBeNull(); // not even the item of the 'publishing' job (the oldest) was claimed
    expect((await db.query(`select status from bulk_items where id='${id(8)}'`)).rows[0]).toEqual({ status: "pending" });
    await db.exec(`update bulk_items set status='done' where id='${id(1)}'`);
    expect((await claim())?.id).toBe(id(2));
  });

  it("respects excluded accounts and a future next_attempt_at", async () => {
    await db.exec(`update bulk_items set status='pending' where job_id='${J1}';
      update bulk_items set status='done' where id='${id(1)}';
      update bulk_items set next_attempt_at = now() + interval '1 minute' where id='${id(3)}'`);
    expect(await claim([ACC1])).toBeNull();
    expect((await claim())?.id).toBe(id(2));
  });

  it("running stuck for more than 10 min comes back with needs_check", async () => {
    await db.exec(`update bulk_items set status='running', started_at = now() - interval '11 minutes' where id='${id(2)}'`);
    expect(await claim()).toMatchObject({ id: id(2), needs_check: true });
    expect(await claim()).toBeNull();
  });

  it("recompute_bulk_job counts done/failed and sets the status", async () => {
    await db.exec(`update bulk_items set status='done' where id in ('${id(1)}','${id(2)}'); update bulk_items set status='failed' where id='${id(3)}'`);
    const r = await db.query<{ status: string; done: number; failed: number }>(`select status, done, failed from recompute_bulk_job('${J1}')`);
    expect(r.rows[0]).toEqual({ status: "partial", done: 2, failed: 1 });
  });

  it("does not claim an item of an account that already has 2 recent running", async () => {
    await db.exec(`update bulk_items set status='done' where job_id='${J1}';
      insert into bulk_items(id,job_id,ad_account_id,level,seq,name,status,started_at) values
        ('${id(20)}','${J1}','${ACC2}','campaign',20,'r1','running',now()),
        ('${id(21)}','${J1}','${ACC2}','campaign',21,'r2','running',now()),
        ('${id(22)}','${J1}','${ACC2}','campaign',22,'p','pending',null)`);
    expect(await claim()).toBeNull();
    await db.exec(`update bulk_items set status='done' where id='${id(21)}'`);
    expect((await claim())?.id).toBe(id(22));
  });

  it("touch_bulk_item renews started_at only for the owner and only for service_role", async () => {
    const [it] = (await db.query<{ id: string; claim_token: string }>(
      `update bulk_items set status='running', started_at = now() - interval '9 minutes', claim_token = gen_random_uuid()
        where id='${id(22)}' returning id, claim_token`)).rows;
    const touch = async (tok: string) =>
      (await db.query<{ ok: boolean }>(`select touch_bulk_item($1::uuid, $2::uuid) as ok`, [it.id, tok])).rows[0].ok;
    expect(await touch("00000000-0000-0000-0000-000000000000")).toBe(false);
    expect(await touch(it.claim_token)).toBe(true);
    const r = await db.query<{ fresh: boolean }>(`select started_at > now() - interval '1 minute' as fresh from bulk_items where id='${id(22)}'`);
    expect(r.rows[0].fresh).toBe(true);
    await db.exec("set role authenticated");
    try {
      await expect(db.query(`select touch_bulk_item('${it.id}', '${it.claim_token}')`)).rejects.toThrow(/permission denied/);
    } finally {
      await db.exec("reset role");
    }
  });

  it("a job in the trash (deleted_at) is never claimed", async () => {
    await db.exec(`update bulk_items set status='pending', next_attempt_at = null where id='${id(22)}'; update bulk_jobs set deleted_at = now() where id='${J1}'`);
    expect(await claim()).toBeNull();
    await db.exec(`update bulk_jobs set deleted_at = null where id='${J1}'`);
    expect((await claim())?.id).toBe(id(22));
  });
});
