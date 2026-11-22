import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "00000000-0000-0000-0000-000000000001";
const GESTOR = "00000000-0000-0000-0000-000000000002";
const GESTOR2 = "00000000-0000-0000-0000-000000000003";
const VIS = "00000000-0000-0000-0000-000000000004";
const ACC1 = "10000000-0000-0000-0000-000000000001";
const ACC2 = "10000000-0000-0000-0000-000000000002";

let db: PGlite;

// executa como `authenticated` com o usuário dado; sempre volta ao superuser
async function as<T>(uid: string, sql: string): Promise<T[]> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false)`);
  try {
    return (await db.query<T>(sql)).rows;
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
  `);
  await db.exec(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0003_sync_uniques.sql", "utf8"));
  // 0004 guarda o insert no bucket: roda sem storage.buckets e com ele (stub)
  await db.exec(readFileSync("supabase/migrations/0004_media.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0008_hardening.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0009_app_connections.sql", "utf8"));
  await db.exec(`
    insert into auth.users values ('${DONO}','d@x'),('${GESTOR}','g@x'),('${GESTOR2}','g2@x'),('${VIS}','v@x');
    insert into members values ('${DONO}','Dono','dono'),('${GESTOR}','Gestor','gestor'),
      ('${GESTOR2}','Gestor2','gestor'),('${VIS}','Vis','visualizador');
    insert into connections(id,kind,name,token_enc,created_by)
      values ('20000000-0000-0000-0000-000000000001','profile','c1','segredo','${DONO}');
    insert into ad_accounts(id,connection_id,fb_account_id,name) values
      ('${ACC1}','20000000-0000-0000-0000-000000000001','act_1','A1'),
      ('${ACC2}','20000000-0000-0000-0000-000000000001','act_2','A2');
    insert into member_accounts values ('${GESTOR2}','${ACC1}');
  `);
});

describe("migration + RLS", () => {
  it("gestor sem conta liberada vê 0 ad_accounts", async () => {
    expect(await as(GESTOR, "select id from ad_accounts")).toHaveLength(0);
  });
  it("gestor com uma conta liberada vê só ela", async () => {
    const r = await as<{ id: string }>(GESTOR2, "select id from ad_accounts");
    expect(r.map((x) => x.id)).toEqual([ACC1]);
  });
  it("dono vê todas", async () => {
    expect(await as(DONO, "select id from ad_accounts")).toHaveLength(2);
  });
  it("app_secret_enc não é selecionável; app_id e permissions sim; kind 'app' é aceito", async () => {
    await db.exec("insert into connections(id,kind,name,token_enc,app_id,app_secret_enc) values ('20000000-0000-0000-0000-0000000000a1','app','meu app','t','123456','seg')");
    await expect(as(DONO, "select app_secret_enc from connections")).rejects.toThrow(/permission denied/);
    await expect(as(DONO, "select * from connections")).rejects.toThrow(/permission denied/);
    expect(await as(DONO, "select app_id, permissions from connections where kind='app'")).toEqual([{ app_id: "123456", permissions: [] }]);
    await db.exec("delete from connections where kind='app'");
  });
  it("token_enc não é selecionável e gestor não insere em connections", async () => {
    await expect(as(DONO, "select token_enc from connections")).rejects.toThrow(/permission denied/);
    await expect(as(DONO, "select * from connections")).rejects.toThrow(/permission denied/);
    expect(await as(DONO, "select id, name from connections")).toHaveLength(1);
    await expect(
      as(GESTOR, "insert into connections(kind,name,token_enc) values ('profile','x','y')"),
    ).rejects.toThrow(/row-level security/);
  });
  it("visualizador não insere nem atualiza bulk_jobs", async () => {
    await expect(
      as(VIS, `insert into bulk_jobs(name,config,created_by) values ('j','{}','${VIS}')`),
    ).rejects.toThrow(/row-level security/);
    await db.exec(`insert into bulk_jobs(id,name,config,created_by) values ('30000000-0000-0000-0000-000000000001','j','{}','${DONO}')`);
    const r = await as(VIS, "update bulk_jobs set name='z' returning id");
    expect(r).toHaveLength(0);
  });
  it("dono atualiza job de gestor", async () => {
    const J = "30000000-0000-0000-0000-000000000002";
    await db.exec(`insert into bulk_jobs(id,name,config,created_by) values ('${J}','g','{}','${GESTOR}')`);
    expect(await as(DONO, `update bulk_jobs set status='canceled' where id='${J}' returning id`)).toHaveLength(1);
  });
  it("gestor não vê job cujos itens estão só em conta não liberada", async () => {
    const J = "30000000-0000-0000-0000-000000000003";
    await db.exec(`insert into bulk_jobs(id,name,config,created_by) values ('${J}','x','{}','${DONO}');
      insert into bulk_items(job_id,ad_account_id,level,name) values ('${J}','${ACC2}','campaign','c')`);
    expect(await as(GESTOR2, `select id from bulk_jobs where id='${J}'`)).toHaveLength(0);
    expect(await as(DONO, `select id from bulk_jobs where id='${J}'`)).toHaveLength(1);
  });
  it("apagar connection preserva ad_account e bulk_items", async () => {
    await db.exec(`insert into connections(id,kind,name,token_enc) values ('20000000-0000-0000-0000-000000000009','profile','tmp','x');
      insert into ad_accounts(id,connection_id,fb_account_id,name) values ('10000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000009','act_9','A9');
      insert into bulk_items(job_id,ad_account_id,level,name) values ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000009','campaign','k');
      delete from connections where id='20000000-0000-0000-0000-000000000009'`);
    const a = await db.query("select connection_id from ad_accounts where id='10000000-0000-0000-0000-000000000009'");
    expect(a.rows).toHaveLength(1);
    const i = await db.query("select 1 from bulk_items where ad_account_id='10000000-0000-0000-0000-000000000009'");
    expect(i.rows).toHaveLength(1);
  });
  it("gestor não escreve em bulk_items direto (nem na conta liberada)", async () => {
    const J = "30000000-0000-0000-0000-000000000003";
    await expect(as(GESTOR2, `insert into bulk_items(job_id,ad_account_id,level,name) values ('${J}','${ACC1}','campaign','x')`)).rejects.toThrow(/permission denied/);
    await expect(as(GESTOR2, "update bulk_items set status='pending', fb_id=null")).rejects.toThrow(/permission denied/);
    await expect(as(GESTOR2, "delete from bulk_items")).rejects.toThrow(/permission denied/);
    await expect(as(DONO, "delete from bulk_items")).rejects.toThrow(/permission denied/);
  });
  it("remover usuário com histórico mantém as linhas, sem usuário, e guarda actor_name", async () => {
    const U = "00000000-0000-0000-0000-000000000009";
    await db.exec(`insert into auth.users values ('${U}','u@x'); insert into members values ('${U}','Fulano','gestor');
      insert into activity_log(user_id,actor_name,action,result) values ('${U}','Fulano','x.y','ok');
      insert into bulk_jobs(id,name,config,created_by) values ('30000000-0000-0000-0000-000000000009','h','{}','${U}');
      insert into presets(name,kind,created_by) values ('p','naming','${U}');
      insert into connections(kind,name,token_enc,created_by) values ('profile','cc','t','${U}');
      delete from auth.users where id='${U}'`);
    const a = await db.query("select user_id, actor_name from activity_log where action='x.y'");
    expect(a.rows).toEqual([{ user_id: null, actor_name: "Fulano" }]);
    expect((await db.query("select 1 from bulk_jobs where id='30000000-0000-0000-0000-000000000009' and created_by is null")).rows).toHaveLength(1);
    expect((await db.query("select 1 from presets where name='p' and created_by is null")).rows).toHaveLength(1);
    expect((await db.query("select 1 from connections where name='cc' and created_by is null")).rows).toHaveLength(1);
  });
  it("0004 cria o bucket media privado quando storage.buckets existe", async () => {
    const bloco = readFileSync("supabase/migrations/0004_media.sql", "utf8").split("do $$")[1];
    await db.exec(`create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])`);
    await db.exec("do $$" + bloco);
    await db.exec("do $$" + bloco); // idempotente
    const r = await db.query<{ public: boolean }>("select public from storage.buckets where id='media'");
    expect(r.rows).toEqual([{ public: false }]);
  });
});
