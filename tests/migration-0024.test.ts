import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "30000000-0000-0000-0000-000000000001";
const GESTOR = "30000000-0000-0000-0000-000000000002";
const VISUALIZADOR = "30000000-0000-0000-0000-000000000003";
const ESTRANHO = "30000000-0000-0000-0000-000000000004";
const TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
let db: PGlite;

async function como<T>(uid: string, sql: string, params: unknown[] = []) {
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
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${VISUALIZADOR}'), ('${ESTRANHO}');
    insert into members(user_id,name,role) values
      ('${DONO}','d','dono'),
      ('${GESTOR}','g','gestor'),
      ('${VISUALIZADOR}','v','visualizador');
  `);
});

describe("0024 proteção Anti-Spy / Anti-Clone", () => {
  it("RLS: gestor/dono gerenciam landing_protections, visualizador só lê e estranho não acessa", async () => {
    const [{ id }] = await como<{ id: string }>(
      GESTOR,
      `insert into landing_protections(name,token,allowed_domains,redirect_url,created_by)
       values ('Oferta Principal',$1,array['meusite.com.br'],'https://meusite.com.br/oferta',$2) returning id`,
      [TOKEN, GESTOR],
    );

    expect(await como(VISUALIZADOR, "select id, name from landing_protections where id = $1", [id])).toEqual([
      { id, name: "Oferta Principal" },
    ]);
    expect(await como(ESTRANHO, "select id from landing_protections")).toEqual([]);
    await expect(
      como(
        VISUALIZADOR,
        `insert into landing_protections(name,token,allowed_domains,redirect_url)
         values ('Bloqueado','ffffffffffffffffffffffffffffffff',array['x.com'],'https://x.com')`,
      ),
    ).rejects.toThrow();
    // visualizador não apaga (RLS filtra 0 linhas; o registro permanece intacto)
    expect(await como(VISUALIZADOR, "delete from landing_protections where id = $1 returning id", [id])).toEqual([]);
    expect(await como(VISUALIZADOR, "select id from landing_protections where id = $1", [id])).toEqual([{ id }]);
  });

  it("CHECK constraints rejeitam token inválido, domínios vazios e redirect não HTTP(S)", async () => {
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

  it("record_clone_event é restrita a service_role, ignora domínios permitidos/inativos, agrega hits e aplica teto de 200", async () => {
    // authenticated não pode chamar record_clone_event nem inserir em landing_clone_events
    await expect(
      como(GESTOR, "select record_clone_event($1,'clonador.net','https://clonador.net','clone')", [TOKEN]),
    ).rejects.toThrow();
    await expect(
      como(
        DONO,
        "insert into landing_clone_events(protection_id,detected_host,kind) select id,'x.com','clone' from landing_protections limit 1",
      ),
    ).rejects.toThrow();

    // token inexistente -> false
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event('00000000000000000000000000000000','clonador.net',null,'clone') as ok")).rows[0].ok,
    ).toBe(false);

    // domínio autorizado (inclusive com ponto final) e subdomínio -> ignorados para kind='clone'
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br','https://meusite.com.br','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br.','https://meusite.com.br','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'promo.meusite.com.br','https://promo.meusite.com.br','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    // hosts degenerados ("...", "a..b") -> rejeitados
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'...',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'a..b',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);

    // flags desativadas no perfil rejeitam os tipos correspondentes (sem consumir cota)
    await como(GESTOR, "update landing_protections set anti_clone = true, anti_spy = false, block_iframe = false where token = $1", [TOKEN]);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br',null,'spy') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br',null,'iframe') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    await como(GESTOR, "update landing_protections set anti_clone = false, anti_spy = true, block_iframe = true where token = $1", [TOKEN]);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'fakemeusite.com.br',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br',null,'iframe') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);
    await como(GESTOR, "update landing_protections set anti_clone = true, anti_spy = true, block_iframe = true where token = $1", [TOKEN]);

    // domínio parecido (não subdomínio) e evento spy no domínio oficial -> registrados
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'fakemeusite.com.br','https://fakemeusite.com.br/a','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'fakemeusite.com.br','https://fakemeusite.com.br/b','clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'meusite.com.br','https://meusite.com.br/oferta','spy') as ok", [TOKEN])).rows[0].ok,
    ).toBe(true);

    const eventos = await como<{ detected_host: string; detected_url: string | null; kind: string; hits: number }>(
      VISUALIZADOR,
      "select detected_host, detected_url, kind, hits from landing_clone_events order by kind, detected_host",
    );
    expect(eventos).toEqual([
      { detected_host: "fakemeusite.com.br", detected_url: "https://fakemeusite.com.br/b", kind: "clone", hits: 2 },
      { detected_host: "meusite.com.br", detected_url: "https://meusite.com.br/oferta", kind: "spy", hits: 1 },
    ]);

    // visualizador não limpa alertas (0 linhas removidas); gestor limpa
    expect(await como(VISUALIZADOR, "delete from landing_clone_events returning id")).toEqual([]);
    expect(await como(VISUALIZADOR, "select count(*)::int as n from landing_clone_events")).toEqual([{ n: 2 }]);
    await como(GESTOR, "delete from landing_clone_events");
    expect(await como(GESTOR, "select id from landing_clone_events")).toEqual([]);

    // teto de 200 chaves distintas por perfil (já existentes continuam incrementando)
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

    // perfil pausado não aceita novos eventos
    await como(GESTOR, "update landing_protections set active = false where token = $1", [TOKEN]);
    expect(
      (await db.query<{ ok: boolean }>("select record_clone_event($1,'clone-1.example.com',null,'clone') as ok", [TOKEN])).rows[0].ok,
    ).toBe(false);

    // cascade ao excluir o perfil
    await como(DONO, "delete from landing_protections where token = $1", [TOKEN]);
    expect((await db.query("select id from landing_clone_events")).rows).toEqual([]);
  });
});
