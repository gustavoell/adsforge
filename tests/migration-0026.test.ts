import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "40000000-0000-0000-0000-000000000001";
const GESTOR = "40000000-0000-0000-0000-000000000002";
const VISUALIZADOR = "40000000-0000-0000-0000-000000000003";
const ESTRANHO = "40000000-0000-0000-0000-000000000004";
const CONN_ID = "40000000-0000-0000-0000-000000000010";
const PAGE_1 = "40000000-0000-0000-0000-000000000011";
const PAGE_2 = "40000000-0000-0000-0000-000000000012";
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
  for (const f of ["0001_init", "0020_paginas_categoria", "0026_paginas_pools_blacklist"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${VISUALIZADOR}'), ('${ESTRANHO}');
    insert into members(user_id,name,role) values
      ('${DONO}','d','dono'),
      ('${GESTOR}','g','gestor'),
      ('${VISUALIZADOR}','v','visualizador');
    insert into connections(id,kind,name,token_enc) values ('${CONN_ID}','profile','Perfil 1','tok');
    insert into pages(id,connection_id,fb_page_id,name) values
      ('${PAGE_1}','${CONN_ID}','1001','Pagina A'),
      ('${PAGE_2}','${CONN_ID}','1002','Pagina B');
  `);
});

describe("0026 páginas: blacklist e pools", () => {
  it("adiciona colunas blacklisted e blacklisted_at em pages com default false e restrição de update por papel", async () => {
    const iniciais = await como<{ id: string; blacklisted: boolean; blacklisted_at: string | null }>(
      VISUALIZADOR,
      "select id, blacklisted, blacklisted_at from pages order by fb_page_id",
    );
    expect(iniciais).toEqual([
      { id: PAGE_1, blacklisted: false, blacklisted_at: null },
      { id: PAGE_2, blacklisted: false, blacklisted_at: null },
    ]);

    // visualizador não atualiza blacklist (RLS filtra 0 linhas)
    expect(
      await como(
        VISUALIZADOR,
        "update pages set blacklisted = true, blacklisted_at = now() where id = $1 returning id",
        [PAGE_1],
      ),
    ).toEqual([]);

    // estranho não lê nem atualiza
    expect(await como(ESTRANHO, "select id from pages")).toEqual([]);

    // gestor atualiza blacklist
    const updated = await como<{ id: string; blacklisted: boolean }>(
      GESTOR,
      "update pages set blacklisted = true, blacklisted_at = now() where id = $1 returning id, blacklisted",
      [PAGE_1],
    );
    expect(updated).toEqual([{ id: PAGE_1, blacklisted: true }]);

    // nem gestor pode alterar colunas protegidas como name via authenticated
    await expect(como(GESTOR, "update pages set name = 'Hack' where id = $1", [PAGE_1])).rejects.toThrow();

    // restaura para testes seguintes
    await como(DONO, "update pages set blacklisted = false, blacklisted_at = null where id = $1", [PAGE_1]);
  });

  it("RLS de page_pools e page_pool_items: is_member() lê; dono/gestor escrevem; visualizador e estranho bloqueados", async () => {
    const [{ id: poolId }] = await como<{ id: string }>(
      GESTOR,
      "insert into page_pools(name, description, created_by) values ('Pool Oferta', 'Principal', $1) returning id",
      [GESTOR],
    );

    await como(
      GESTOR,
      "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, 0), ($1, $3, 1)",
      [poolId, PAGE_1, PAGE_2],
    );

    // visualizador lê ambos
    expect(await como(VISUALIZADOR, "select name from page_pools where id = $1", [poolId])).toEqual([
      { name: "Pool Oferta" },
    ]);
    expect(
      await como(VISUALIZADOR, "select page_id, position from page_pool_items where pool_id = $1 order by position", [
        poolId,
      ]),
    ).toEqual([
      { page_id: PAGE_1, position: 0 },
      { page_id: PAGE_2, position: 1 },
    ]);

    // estranho não vê nada e não insere
    expect(await como(ESTRANHO, "select id from page_pools")).toEqual([]);
    expect(await como(ESTRANHO, "select pool_id from page_pool_items")).toEqual([]);
    await expect(como(ESTRANHO, "insert into page_pools(name) values ('Intruso')")).rejects.toThrow();

    // visualizador não cria, não edita, não apaga
    await expect(como(VISUALIZADOR, "insert into page_pools(name) values ('Bloqueado')")).rejects.toThrow();
    await expect(
      como(VISUALIZADOR, "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, 2)", [
        poolId,
        PAGE_1,
      ]),
    ).rejects.toThrow();
    expect(await como(VISUALIZADOR, "update page_pools set name = 'X' where id = $1 returning id", [poolId])).toEqual([]);
    expect(await como(VISUALIZADOR, "delete from page_pools where id = $1 returning id", [poolId])).toEqual([]);
    expect(await como(VISUALIZADOR, "delete from page_pool_items where pool_id = $1 returning page_id", [poolId])).toEqual(
      [],
    );

    // PK composta impede duplicidade no mesmo pool
    await expect(
      como(DONO, "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, 5)", [poolId, PAGE_1]),
    ).rejects.toThrow();

    // check constraints rejeitam nome vazio e posição negativa
    await expect(como(DONO, "insert into page_pools(name) values ('   ')")).rejects.toThrow();
    await expect(
      como(DONO, "insert into page_pool_items(pool_id, page_id, position) values ($1, $2, -1)", [poolId, PAGE_1]),
    ).rejects.toThrow();

    // cascade ao excluir o pool remove os itens
    await como(DONO, "delete from page_pools where id = $1", [poolId]);
    expect(await como(DONO, "select pool_id from page_pool_items where pool_id = $1", [poolId])).toEqual([]);
  });
});
