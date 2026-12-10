import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "30000000-0000-0000-0000-000000000001";
const MANAGER = "30000000-0000-0000-0000-000000000002";
const VIEWER = "30000000-0000-0000-0000-000000000003";
const STRANGER = "30000000-0000-0000-0000-000000000004";
const TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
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
  for (const f of ["0001_init", "0024_protecao"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${VIEWER}'), ('${STRANGER}');
    insert into members(user_id,name,role) values
      ('${OWNER}','d','dono'),
      ('${MANAGER}','g','gestor'),
      ('${VIEWER}','v','visualizador');
  `);
});

describe("0024 Anti-Spy / Anti-Clone protection", () => {
  it("RLS: manager/owner manage landing_protections, viewer only reads and a stranger has no access", async () => {
    const [{ id }] = await asUser<{ id: string }>(
      MANAGER,
      `insert into landing_protections(name,token,allowed_domains,redirect_url,created_by)
       values ('Oferta Principal',$1,array['meusite.com.br'],'https://meusite.com.br/oferta',$2) returning id`,
      [TOKEN, MANAGER],
    );

    expect(await asUser(VIEWER, "select id, name from landing_protections where id = $1", [id])).toEqual([
      { id, name: "Oferta Principal" },
    ]);
    expect(await asUser(STRANGER, "select id from landing_protections")).toEqual([]);
    await expect(
      asUser(
        VIEWER,
        `insert into landing_protections(name,token,allowed_domains,redirect_url)
         values ('Bloqueado','ffffffffffffffffffffffffffffffff',array['x.com'],'https://x.com')`,
      ),
    ).rejects.toThrow();
    // viewer cannot delete (RLS filters 0 rows; the record stays intact)
    expect(await asUser(VIEWER, "delete from landing_protections where id = $1 returning id", [id])).toEqual([]);
    expect(await asUser(VIEWER, "select id from landing_protections where id = $1", [id])).toEqual([{ id }]);
  });

  it("CHECK constraints reject an invalid token, empty domains and a non-HTTP(S) redirect", async () => {
    await expect(
      db.query(
        `insert into landing_protections(name,token,allowed_domains,redirect_url)
         values ('BadToken','curto',array['ok.com'],'https://ok.com')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        `insert into landing_protections(name,token,allowed_domains,redirect_url)
         values ('SemDom','11111111111111111111111111111111',array[]::text[],'https://ok.com')`,
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        `insert into landing_protections(name,token,allowed_domains,redirect_url)
         values ('BadUrl','22222222222222222222222222222222',array['ok.com'],'javascript:alert(1)')`,
      ),
    ).rejects.toThrow();
  });

  it("record_clone_event is restricted to service_role, ignores allowed/inactive domains, aggregates hits and enforces a cap of 200", async () => {
    // authenticated can neither call record_clone_event nor insert into landing_clone_events
    await expect(
      asUser(MANAGER, "select record_clone_event($1,'clonador.net','https://clonador.net','clone')", [TOKEN]),
    ).rejects.toThrow();
    await expect(
      asUser(
        OWNER,
        "insert into landing_clone_events(protection_id,detected_host,kind) select id,'x.com','clone' from landing_protections limit 1",
      ),
    ).rejects.toThrow();

    // nonexistent token -> false
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event('00000000000000000000000000000000','clonador.net',null,'clone') as ok")).rows[0].ok,
    ).toBe(false);

    // allowed domain (even with a trailing dot) and subdomain -> ignored for kind='clone'
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br','https://meusite.com.br','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br.','https://meusite.com.br','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'promo.meusite.com.br','https://promo.meusite.com.br','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    // degenerate hosts ("...", "a..b") -> rejected
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'...',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'a..b',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);

    // flags disabled on the profile reject the matching kinds (without consuming quota)
    await asUser(MANAGER, "update landing_protections set anti_clone = true, anti_spy = false, block_iframe = false where token = $1", [TOKEN]);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br',null,'spy') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br',null,'iframe') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    await asUser(MANAGER, "update landing_protections set anti_clone = false, anti_spy = true, block_iframe = true where token = $1", [TOKEN]);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'fakemeusite.com.br',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br',null,'iframe') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    await asUser(MANAGER, "update landing_protections set anti_clone = true, anti_spy = true, block_iframe = true where token = $1", [TOKEN]);

    // look-alike domain (not a subdomain) and spy event on the official domain -> recorded
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'fakemeusite.com.br','https://fakemeusite.com.br/a','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'fakemeusite.com.br','https://fakemeusite.com.br/b','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br','https://meusite.com.br/oferta','spy') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);

    const events = await asUser<{ detected_host: string; detected_url: string | null; kind: string; hits: number }>(
      VIEWER,
      "select detected_host, detected_url, kind, hits from landing_clone_events order by kind, detected_host",
    );
    expect(events).toEqual([
      { detected_host: "fakemeusite.com.br", detected_url: "https://fakemeusite.com.br/b", kind: "clone", hits: 2 },
      { detected_host: "meusite.com.br", detected_url: "https://meusite.com.br/oferta", kind: "spy", hits: 1 },
    ]);

    // viewer cannot clear alerts (0 rows removed); manager can
    expect(await asUser(VIEWER, "delete from landing_clone_events returning id")).toEqual([]);
    expect(await asUser(VIEWER, "select count(*)::int as n from landing_clone_events")).toEqual([{ n: 2 }]);
    await asUser(MANAGER, "delete from landing_clone_events");
    expect(await asUser(MANAGER, "select id from landing_clone_events")).toEqual([]);

    // cap of 200 distinct keys per profile (existing ones keep incrementing)
    await db.exec(`
      insert into landing_clone_events (protection_id, detected_host, kind)
      select p.id, 'clone-' || g || '.example.com', 'clone'
      from landing_protections p, generate_series(1, 200) g
      where p.token = '${TOKEN}';
    `);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'clone-201.example.com',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'clone-1.example.com',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);
    const hits1 = (await db.query<{ hits: number }>("select hits from landing_clone_events where detected_host = 'clone-1.example.com'")).rows[0].hits;
    expect(hits1).toBe(2);

    // paused profile accepts no new events
    await asUser(MANAGER, "update landing_protections set active = false where token = $1", [TOKEN]);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'clone-1.example.com',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);

    // cascade when deleting the profile
    await asUser(OWNER, "delete from landing_protections where token = $1", [TOKEN]);
    expect((await db.query("select id from landing_clone_events")).rows).toEqual([]);
  });
});
