import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const ME = "21000000-0000-0000-0000-000000000001";
const OTHER = "21000000-0000-0000-0000-000000000002";
const S_CURRENT = "a1000000-0000-0000-0000-000000000001";
const S_PHONE = "a1000000-0000-0000-0000-000000000002";
const S_EXPIRED = "a1000000-0000-0000-0000-000000000003";
const S_OTHER = "a1000000-0000-0000-0000-000000000004";
let db: PGlite;

// like PostgREST: authenticated role with the JWT (sub and session_id) in the request settings
async function asUser<T>(uid: string, sessionId: string, sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({ sub: uid, session_id: sessionId });
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '${claims}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claims', '', false);");
  }
}

beforeAll(async () => {
  db = new PGlite();
  // the bare minimum of Supabase Auth's auth.sessions/refresh_tokens (column names and types from there)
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
    insert into auth.users values ('${ME}'), ('${OTHER}');
    insert into auth.sessions values
      ('${S_CURRENT}', '${ME}', '2026-12-01 10:00Z', '2026-12-01 10:00Z', '2026-12-05 12:00', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0', '200.1.2.3', null),
      ('${S_PHONE}', '${ME}', '2026-11-20 08:00Z', '2026-11-20 08:00Z', '2026-12-04 09:30', 'Mozilla/5.0 (iPhone) Safari/604.1', '10.0.0.7', null),
      ('${S_EXPIRED}', '${ME}', '2026-01-01 08:00Z', '2026-01-01 08:00Z', null, 'x', null, '2026-02-01Z'),
      ('${S_OTHER}', '${OTHER}', '2026-12-02 08:00Z', '2026-12-02 08:00Z', null, 'y', '1.1.1.1', null);
    insert into auth.refresh_tokens(token, user_id, session_id) values ('t1', '${ME}', '${S_PHONE}'), ('t2', '${OTHER}', '${S_OTHER}');
  `);
});

describe("0021 sessions", () => {
  it("lists only the user's own valid sessions, current one first, with last use in UTC", async () => {
    const r = await asUser<{ id: string; ip: string; atual: boolean; ultimo_uso: Date }>(ME, S_CURRENT, "select id, ip, atual, ultimo_uso from minhas_sessoes()");
    expect(r.map((s) => [s.id, s.ip, s.atual])).toEqual([[S_CURRENT, "200.1.2.3", true], [S_PHONE, "10.0.0.7", false]]);
    expect(new Date(r[1].ultimo_uso).toISOString()).toBe("2026-12-04T09:30:00.000Z");
  });

  it("ends one of the user's own sessions (and its refresh tokens), but not the current one nor someone else's", async () => {
    expect(await asUser(ME, S_CURRENT, "select encerrar_sessao($1) as ok", [S_OTHER])).toEqual([{ ok: false }]);
    expect(await asUser(ME, S_CURRENT, "select encerrar_sessao($1) as ok", [S_CURRENT])).toEqual([{ ok: false }]);
    expect(await asUser(ME, S_CURRENT, "select encerrar_sessao($1) as ok", [S_PHONE])).toEqual([{ ok: true }]);
    expect((await db.query("select session_id from auth.refresh_tokens")).rows).toEqual([{ session_id: S_OTHER }]);
    expect((await db.query("select id from auth.sessions order by id")).rows.map((r) => (r as { id: string }).id)).toEqual([S_CURRENT, S_EXPIRED, S_OTHER]);
  });

  it("anon cannot execute; authenticated cannot read auth.sessions directly", async () => {
    await db.exec("set role anon");
    await expect(db.query("select * from minhas_sessoes()")).rejects.toThrow();
    await db.exec("reset role");
    await expect(asUser(ME, S_CURRENT, "select * from auth.sessions")).rejects.toThrow();
  });
});
