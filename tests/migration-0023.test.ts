import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "20000000-0000-0000-0000-000000000001";
const MANAGER = "20000000-0000-0000-0000-000000000002";
const OUTSIDER = "20000000-0000-0000-0000-000000000003";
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
  for (const f of ["0001_init", "0009_app_connections", "0023_proxies"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${OUTSIDER}');
    insert into members(user_id,name,role) values ('${OWNER}','d','dono'), ('${MANAGER}','g','gestor');
  `);
});

describe("0023 proxies and leak protection", () => {
  it("proxy_settings starts with a single row (id=1) and only service_role writes; members read", async () => {
    expect(await asUser(MANAGER, "select id, block_ip_leak, require_remote_dns from proxy_settings")).toEqual([
      { id: 1, block_ip_leak: false, require_remote_dns: true },
    ]);
    await expect(asUser(MANAGER, "update proxy_settings set block_ip_leak = true where id = 1")).rejects.toThrow();
    await expect(asUser(OUTSIDER, "select id from proxy_settings")).resolves.toEqual([]);
  });

  it("proxies: secrets (username_enc, password_enc) hidden from authenticated and only the owner reads safe columns", async () => {
    const [{ id }] = await db
      .query<{ id: string }>(
        `insert into proxies(name,protocol,host,port,username_enc,password_enc,has_auth,country)
         values ('US #1','socks5','198.51.100.10',1080,'enc_u','enc_p',true,'US') returning id`,
      )
      .then((r) => r.rows);

    expect(await asUser(OWNER, "select id, name, protocol, host, port, has_auth, country from proxies")).toEqual([
      { id, name: "US #1", protocol: "socks5", host: "198.51.100.10", port: 1080, has_auth: true, country: "US" },
    ]);
    // manager and outsider neither see the proxy servers nor write
    expect(await asUser(MANAGER, "select id from proxies")).toEqual([]);
    await expect(asUser(OWNER, "select username_enc from proxies")).rejects.toThrow();
    await expect(asUser(OWNER, "select password_enc from proxies")).rejects.toThrow();
    await expect(asUser(OWNER, "delete from proxies where id = $1", [id])).rejects.toThrow();
  });

  it("connections validates modes/ports/country and hides custom proxy credentials from authenticated", async () => {
    const [{ id }] = await db
      .query<{ id: string }>(
        `insert into connections(kind,name,token_enc,proxy_mode,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_username_enc,custom_proxy_password_enc,custom_proxy_has_auth,custom_proxy_country,block_ip_leak)
         values ('system_user','Conta US','tok','custom','https','203.0.113.5',8443,'u_enc','p_enc',true,'US',true) returning id`,
      )
      .then((r) => r.rows);

    expect(
      await asUser(MANAGER, "select id, proxy_mode, custom_proxy_protocol, custom_proxy_country, custom_proxy_has_auth, block_ip_leak from connections where id = $1", [id]),
    ).toEqual([
      {
        id,
        proxy_mode: "custom",
        custom_proxy_protocol: "https",
        custom_proxy_country: "US",
        custom_proxy_has_auth: true,
        block_ip_leak: true,
      },
    ]);
    await expect(asUser(OWNER, "select custom_proxy_host from connections")).rejects.toThrow();
    await expect(asUser(OWNER, "select custom_proxy_password_enc from connections")).rejects.toThrow();
    await expect(
      db.query(`insert into proxies(name,protocol,host,port) values ('Bad','ftp','1.2.3.4',80)`),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into proxies(name,protocol,host,port) values ('BadPort','http','1.2.3.4',70000)`),
    ).rejects.toThrow();
    await expect(
      db.query(`insert into proxies(name,protocol,host,port,country) values ('BadCountry','http','1.2.3.4',8080,'usa')`),
    ).rejects.toThrow();
  });
});
