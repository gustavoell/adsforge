import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "00000000-0000-0000-0000-000000000001";
const MANAGER = "00000000-0000-0000-0000-000000000002";
const OTHER = "00000000-0000-0000-0000-000000000003";
const VIEWER = "00000000-0000-0000-0000-000000000004";
const JOB = "30000000-0000-0000-0000-000000000001";
let db: PGlite;

// runs as `authenticated` (or anon) with the given user; always returns to superuser
async function as<T>(uid: string, sql: string, role = "authenticated"): Promise<T[]> {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid}',false)`);
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const note = async () => (await db.query<{ internal_note: string | null }>(`select internal_note from bulk_jobs where id = '${JOB}'`)).rows[0].internal_note;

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
  for (const f of ["0001_init", "0003_sync_uniques", "0004_media", "0005_worker", "0006_publishing", "0008_hardening", "0011_fila_lixeira", "0015_fila_nota_interna"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users values ('${OWNER}','d@x'),('${MANAGER}','g@x'),('${OTHER}','o@x'),('${VIEWER}','v@x');
    insert into members values ('${OWNER}','Dono','dono'),('${MANAGER}','Gestor','gestor'),('${OTHER}','Outro','gestor'),('${VIEWER}','Vis','visualizador');
    insert into bulk_jobs(id,name,status,created_by) values ('${JOB}','lote','done','${MANAGER}');
  `);
});

describe("0015 job internal note", () => {
  it("existing job has no note", async () => {
    expect(await note()).toBeNull();
  });

  it("creator writes and reads the note through the API (RLS)", async () => {
    const r = await as<{ internal_note: string }>(MANAGER, `update bulk_jobs set internal_note = 'Teste A' where id = '${JOB}' returning internal_note`);
    expect(r).toEqual([{ internal_note: "Teste A" }]);
    expect(await as(MANAGER, `select internal_note from bulk_jobs where id = '${JOB}'`)).toEqual([{ internal_note: "Teste A" }]);
  });

  it("owner writes and clears (null) the note on someone else's job", async () => {
    expect(await as(OWNER, `update bulk_jobs set internal_note = 'do dono' where id = '${JOB}' returning id`)).toHaveLength(1);
    expect(await note()).toBe("do dono");
    expect(await as(OWNER, `update bulk_jobs set internal_note = null where id = '${JOB}' returning id`)).toHaveLength(1);
    expect(await note()).toBeNull();
  });

  it("manager who did not create the job and viewer cannot write", async () => {
    expect(await as(OTHER, `update bulk_jobs set internal_note = 'x' where id = '${JOB}' returning id`)).toHaveLength(0);
    expect(await as(VIEWER, `update bulk_jobs set internal_note = 'x' where id = '${JOB}' returning id`)).toHaveLength(0);
    expect(await note()).toBeNull();
  });

  it("anon can neither read nor write", async () => {
    await expect(as("", `select internal_note from bulk_jobs`, "anon")).rejects.toThrow(/permission denied/);
    await expect(as("", `update bulk_jobs set internal_note = 'x'`, "anon")).rejects.toThrow(/permission denied/);
  });

  it("accepts 280 characters and rejects 281 and blank text", async () => {
    await db.exec(`update bulk_jobs set internal_note = repeat('a', 280) where id = '${JOB}'`);
    expect((await note())?.length).toBe(280);
    await expect(db.exec(`update bulk_jobs set internal_note = repeat('a', 281) where id = '${JOB}'`)).rejects.toThrow(/bulk_jobs_internal_note_check/);
    await expect(db.exec(`update bulk_jobs set internal_note = '   ' where id = '${JOB}'`)).rejects.toThrow(/bulk_jobs_internal_note_check/);
    await expect(db.exec(`update bulk_jobs set internal_note = '' where id = '${JOB}'`)).rejects.toThrow(/bulk_jobs_internal_note_check/);
  });

  it("running the migration again does not break", async () => {
    await expect(db.exec(readFileSync("supabase/migrations/0015_fila_nota_interna.sql", "utf8"))).resolves.toBeDefined();
  });
});
