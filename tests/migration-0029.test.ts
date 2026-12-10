import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const CONN_1 = "29000000-0000-0000-0000-000000000001";
const CONN_2 = "29000000-0000-0000-0000-000000000002";
const ACC_1 = "29000000-0000-0000-0000-000000000011";
const ACC_2 = "29000000-0000-0000-0000-000000000012";
const ACC_3 = "29000000-0000-0000-0000-000000000013";
const J1 = "29000000-0000-0000-0000-000000000021";
const J2 = "29000000-0000-0000-0000-000000000022";
const J3 = "29000000-0000-0000-0000-000000000023";
const id = (n: number) => `29000000-0000-0000-0000-${String(100 + n).padStart(12, "0")}`;
let db: PGlite;

async function asRole<T>(role: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role ${role}`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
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
    alter role service_role bypassrls; -- as in Supabase
  `);
  for (const f of ["0001_init", "0005_worker", "0006_publishing", "0009_app_connections", "0011_fila_lixeira", "0012_erro_meta", "0023_proxies", "0025_connection_apps", "0029_indices_desempenho"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into connections(id,kind,name,token_enc) values ('${CONN_1}','profile','c1','t'), ('${CONN_2}','profile','c2','t');
    insert into ad_accounts(id,connection_id,fb_account_id,name) values
      ('${ACC_1}','${CONN_1}','act_1','A1'), ('${ACC_2}','${CONN_1}','act_2','A2'), ('${ACC_3}','${CONN_2}','act_3','A3');
    insert into bulk_jobs(id,name,status) values ('${J1}','j1','queued'), ('${J2}','j2','queued'), ('${J3}','j3','queued');
    insert into bulk_items(id,job_id,ad_account_id,level,seq,name,status,error_code,error_raw) values
      ('${id(1)}','${J1}','${ACC_1}','campaign',1,'c1','pending',100,'antigo'),
      ('${id(2)}','${J2}','${ACC_2}','campaign',1,'c2','pending',null,null),
      ('${id(3)}','${J2}','${ACC_2}','campaign',2,'c3','pending',null,null),
      ('${id(4)}','${J1}','${ACC_1}','campaign',3,'c4','done',null,null),
      ('${id(5)}','${J1}','${ACC_1}','campaign',4,'c5','running',null,null),
      ('${id(6)}','${J3}','${ACC_3}','campaign',1,'c6','pending',null,null);
  `);
});

const workerAccount = async (accountId: string) =>
  (await asRole<{ fb_account_id: string; connection_id: string | null; versao: string | null }>("service_role", "select * from worker_conta($1)", [accountId]))[0];

describe("0029 performance indexes and worker functions", () => {
  it("creates the indexes for the worker and Media queries", async () => {
    const rows = (await db.query<{ indexname: string; indexdef: string }>("select indexname, indexdef from pg_indexes where indexname like any($1)", [["bulk_items_%_idx", "ad_accounts_%_idx"]])).rows;
    const def = Object.fromEntries(rows.map((r) => [r.indexname, r.indexdef]));
    expect(def.bulk_items_fb_id_idx).toMatch(/\(fb_id\) WHERE \(fb_id IS NOT NULL\)/);
    expect(def.bulk_items_parent_id_idx).toMatch(/\(parent_id\) WHERE \(parent_id IS NOT NULL\)/);
    expect(def.bulk_items_account_status_idx).toMatch(/\(ad_account_id, status\)/);
    expect(def.bulk_items_claim_idx).toMatch(/\(job_id, seq\) WHERE \(status = ANY \(ARRAY\['pending'::text, 'running'::text\]\)\)/);
    expect(def.bulk_items_creative_uso_idx).toMatch(/\(\(\(payload ->> 'creativeId'::text\)\)\) WHERE \(\(level = 'ad'::text\) AND \(status = 'done'::text\)\)/);
    expect(def.ad_accounts_connection_id_idx).toMatch(/\(connection_id\)/);
  });

  it("reapplying the migration doesn't fail", async () => {
    await db.exec(readFileSync("supabase/migrations/0029_indices_desempenho.sql", "utf8"));
  });

  it("only the service role calls the function", async () => {
    for (const role of ["authenticated", "anon"]) {
      await expect(asRole(role, "select * from fail_pending_by_connection($1, 'x', 'conexao')", [CONN_1])).rejects.toThrow(/permission denied/);
      await expect(asRole(role, "select * from worker_conta($1)", [ACC_1])).rejects.toThrow(/permission denied/);
    }
  });

  // the version invalidates the worker's connection cache: it changes with whatever alters the Meta call, not with app usage
  it("worker_conta: the version is the same for the connection's accounts and changes with connection, apps and proxy", async () => {
    const a1 = await workerAccount(ACC_1);
    expect(a1).toMatchObject({ fb_account_id: "act_1", connection_id: CONN_1, versao: expect.stringMatching(/^[0-9a-f]{32}$/) });
    expect((await workerAccount(ACC_2)).versao).toBe(a1.versao);
    expect((await workerAccount(ACC_3)).versao).not.toBe(a1.versao);

    let current = a1.versao;
    const expectChange = async (sql: string) => {
      await db.exec(sql);
      const v = (await workerAccount(ACC_1)).versao;
      expect(v, sql).not.toBe(current);
      current = v;
    };
    await expectChange(`update connections set token_enc = 'novo', status = 'ok' where id = '${CONN_1}'`);
    await expectChange(`insert into connection_apps(id,connection_id,label,token_enc) values ('${id(50)}','${CONN_1}','APP 2','t2')`);
    await expectChange(`update connection_apps set active = false where id = '${id(50)}'`);
    await expectChange(`update connection_apps set status = 'expired' where id = '${id(50)}'`);
    await expectChange("update proxy_settings set block_ip_leak = true where id = 1");
    await expectChange(`insert into proxies(name,protocol,host,port) values ('p1','socks5','1.1.1.1',1080)`);
    await expectChange(`update connections set proxy_mode = 'pool' where id = '${CONN_1}'`);

    await db.exec(`update connection_apps set last_used_at = now(), last_error = 'Limite' where id = '${id(50)}'`);
    expect((await workerAccount(ACC_1)).versao).toBe(current);
  });

  it("worker_conta: an account without a connection comes without a version and a missing account doesn't come", async () => {
    await db.exec(`update ad_accounts set connection_id = null where id = '${ACC_3}'`);
    expect(await workerAccount(ACC_3)).toEqual({ fb_account_id: "act_3", connection_id: null, versao: null });
    expect(await workerAccount(id(99))).toBeUndefined();
    await db.exec(`update ad_accounts set connection_id = '${CONN_2}' where id = '${ACC_3}'`);
  });

  it("fails only the pending items of the connection's accounts, clears the Meta detail and returns each job once", async () => {
    const jobs = await asRole<{ job_id: string }>("service_role", "select job_id from fail_pending_by_connection($1, 'Reconecte a conexão c1', 'conexao') order by job_id", [CONN_1]);
    expect(jobs.map((r) => r.job_id)).toEqual([J1, J2]);
    const items = (await db.query<{ id: string; status: string; error: string | null; error_kind: string | null; error_code: number | null; error_raw: string | null }>(
      "select id, status, error, error_kind, error_code, error_raw from bulk_items order by id",
    )).rows;
    expect(items).toEqual([
      { id: id(1), status: "failed", error: "Reconecte a conexão c1", error_kind: "conexao", error_code: null, error_raw: null },
      { id: id(2), status: "failed", error: "Reconecte a conexão c1", error_kind: "conexao", error_code: null, error_raw: null },
      { id: id(3), status: "failed", error: "Reconecte a conexão c1", error_kind: "conexao", error_code: null, error_raw: null },
      { id: id(4), status: "done", error: null, error_kind: null, error_code: null, error_raw: null },
      { id: id(5), status: "running", error: null, error_kind: null, error_code: null, error_raw: null },
      { id: id(6), status: "pending", error: null, error_kind: null, error_code: null, error_raw: null },
    ]);
    expect(await asRole("service_role", "select * from fail_pending_by_connection($1, 'x', 'conexao')", [CONN_1])).toEqual([]);
  });
});
