import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const EU = "21000000-0000-0000-0000-000000000001";
const OUTRA = "21000000-0000-0000-0000-000000000002";
const S_ATUAL = "a1000000-0000-0000-0000-000000000001";
const S_CEL = "a1000000-0000-0000-0000-000000000002";
const S_VENCIDA = "a1000000-0000-0000-0000-000000000003";
const S_DELA = "a1000000-0000-0000-0000-000000000004";
let db: PGlite;

// como o PostgREST: papel authenticated com o JWT (sub e session_id) nas configurações da requisição
async function como<T>(uid: string, sessao: string, sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({ sub: uid, session_id: sessao });
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${claims}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claims', '', false);");
  }
}

beforeAll(async () => {
  db = new PGlite();
  // o mínimo de auth.sessions/refresh_tokens do Supabase Auth (nomes e tipos das colunas de lá)
  await db.exec(`
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    create table auth.sessions(
      id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
      created_at timestamptz, updated_at timestamptz, refreshed_at timestamp without time zone,
      user_agent text, ip inet, not_after timestamptz);
    create table auth.refresh_tokens(id bigserial primary key, token text, user_id varchar(255), revoked bool,
      session_id uuid references auth.sessions(id) on delete cascade);
    create role authenticated; create role anon;
    grant usage on schema auth to authenticated, anon;
  `);
  await db.exec(readFileSync("supabase/migrations/0021_sessoes.sql", "utf8"));
  await db.exec(`
    insert into auth.users values ('${EU}'), ('${OUTRA}');
    insert into auth.sessions values
      ('${S_ATUAL}', '${EU}', '2026-12-01 10:00Z', '2026-12-01 10:00Z', '2026-12-05 12:00', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', '200.1.2.3', null),
      ('${S_CEL}', '${EU}', '2026-11-20 08:00Z', '2026-11-20 08:00Z', '2026-12-04 09:30', 'Mozilla/5.0 (iPhone) Safari/604.1', '10.0.0.7', null),
      ('${S_VENCIDA}', '${EU}', '2026-01-01 08:00Z', '2026-01-01 08:00Z', null, 'x', null, '2026-02-01Z'),
      ('${S_DELA}', '${OUTRA}', '2026-12-02 08:00Z', '2026-12-02 08:00Z', null, 'y', '1.1.1.1', null);
    insert into auth.refresh_tokens(token, user_id, session_id) values ('t1', '${EU}', '${S_CEL}'), ('t2', '${OUTRA}', '${S_DELA}');
  `);
});

describe("0021 sessões", () => {
  it("lista só as sessões válidas da própria pessoa, com a atual primeiro e o último uso em UTC", async () => {
    const r = await como<{ id: string; ip: string; atual: boolean; ultimo_uso: Date }>(EU, S_ATUAL, "select id, ip, atual, ultimo_uso from minhas_sessoes()");
    expect(r.map((s) => [s.id, s.ip, s.atual])).toEqual([[S_ATUAL, "200.1.2.3", true], [S_CEL, "10.0.0.7", false]]);
    expect(new Date(r[1].ultimo_uso).toISOString()).toBe("2026-12-04T09:30:00.000Z");
  });

  it("encerra uma sessão própria (e os refresh tokens dela), mas não a atual nem a de outra pessoa", async () => {
    expect(await como(EU, S_ATUAL, "select encerrar_sessao($1) as ok", [S_DELA])).toEqual([{ ok: false }]);
    expect(await como(EU, S_ATUAL, "select encerrar_sessao($1) as ok", [S_ATUAL])).toEqual([{ ok: false }]);
    expect(await como(EU, S_ATUAL, "select encerrar_sessao($1) as ok", [S_CEL])).toEqual([{ ok: true }]);
    expect((await db.query("select session_id from auth.refresh_tokens")).rows).toEqual([{ session_id: S_DELA }]);
    expect((await db.query("select id from auth.sessions order by id")).rows.map((r) => (r as { id: string }).id)).toEqual([S_ATUAL, S_VENCIDA, S_DELA]);
  });

  it("anon não executa; authenticated não lê auth.sessions direto", async () => {
    await db.exec("set role anon");
    await expect(db.query("select * from minhas_sessoes()")).rejects.toThrow();
    await db.exec("reset role");
    await expect(como(EU, S_ATUAL, "select * from auth.sessions")).rejects.toThrow();
  });
});
