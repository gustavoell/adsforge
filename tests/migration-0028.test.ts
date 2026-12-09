import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "28000000-0000-0000-0000-000000000001";
const VISUALIZADOR = "28000000-0000-0000-0000-000000000002";
const CONN_ID = "28000000-0000-0000-0000-000000000010";
const PAGE_1 = "28000000-0000-0000-0000-000000000011";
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
  for (const f of ["0001_init", "0020_paginas_categoria", "0026_paginas_pools_blacklist", "0028_paginas_slots"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${DONO}'), ('${VISUALIZADOR}');
    insert into members(user_id,name,role) values ('${DONO}','d','dono'), ('${VISUALIZADOR}','v','visualizador');
    insert into connections(id,kind,name,token_enc) values ('${CONN_ID}','profile','Perfil 1','tok');
    insert into pages(id,connection_id,fb_page_id,name) values ('${PAGE_1}','${CONN_ID}','1001','Pagina A');
  `);
});

describe("0028 páginas: slots (ads_volume)", () => {
  it("páginas existentes começam sem slots e os membros leem as colunas novas", async () => {
    expect(await como(VISUALIZADOR, "select ads_limit, ads_running, ads_volume_synced_at from pages")).toEqual([
      { ads_limit: null, ads_running: null, ads_volume_synced_at: null },
    ]);
  });

  // só o servidor (cliente admin) grava o que a Meta informou; nem o dono altera pelo cliente do navegador
  it("authenticated não grava slots, nem o dono", async () => {
    await expect(como(DONO, "update pages set ads_limit = 999 where id = $1", [PAGE_1])).rejects.toThrow();
    await expect(como(DONO, "update pages set ads_running = 0, ads_volume_synced_at = now() where id = $1", [PAGE_1])).rejects.toThrow();
    // a blacklist da 0026 continua liberada
    expect(await como(DONO, "update pages set blacklisted = true where id = $1 returning id", [PAGE_1])).toEqual([{ id: PAGE_1 }]);
  });

  it("recusa contagem ou limite negativos", async () => {
    await expect(db.query("update pages set ads_limit = -1 where id = $1", [PAGE_1])).rejects.toThrow();
    await expect(db.query("update pages set ads_running = -1 where id = $1", [PAGE_1])).rejects.toThrow();
    await db.query("update pages set ads_limit = 250, ads_running = 12, ads_volume_synced_at = now() where id = $1", [PAGE_1]);
    expect((await db.query("select ads_limit, ads_running from pages where id = $1", [PAGE_1])).rows).toEqual([{ ads_limit: 250, ads_running: 12 }]);
  });
});
