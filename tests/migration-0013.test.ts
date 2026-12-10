import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const ACC = "10000000-0000-0000-0000-000000000001";
const LIVE = "30000000-0000-0000-0000-000000000001";
const TRASHED = "30000000-0000-0000-0000-000000000002";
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
  for (const f of ["0001_init", "0003_sync_uniques", "0004_media", "0005_worker", "0006_publishing", "0011_fila_lixeira", "0013_lixeira_grafico_perfis_criado"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into ad_accounts(id,fb_account_id,name) values ('${ACC}','act_1','A1');
    insert into bulk_jobs(id,name,status) values ('${LIVE}','vivo','done'), ('${TRASHED}','lixo','done');
    update bulk_jobs set deleted_at = now() where id = '${TRASHED}';
    insert into bulk_items(job_id,ad_account_id,level,seq,name,status,started_at) values
      ('${LIVE}','${ACC}','campaign',1,'a','done',now()), ('${TRASHED}','${ACC}','campaign',1,'b','done',now());
    insert into connections(kind,name,token_enc) values ('profile','p','x');
  `);
});

describe("0013", () => {
  it("created_per_day ignores jobs in the trash", async () => {
    const r = await db.query<{ n: number }>("select sum(n)::int as n from created_per_day(7)");
    expect(r.rows[0].n).toBe(1);
  });
  it("connections.created_at is filled in and authenticated may read it (rows still follow RLS)", async () => {
    expect((await db.query<{ created_at: string | null }>("select created_at from connections")).rows[0].created_at).not.toBeNull();
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select created_at from connections")).resolves.toBeDefined();
    } finally {
      await db.exec("reset role");
    }
  });
});
