import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "00000000-0000-0000-0000-000000000001";
const GESTOR = "00000000-0000-0000-0000-000000000002";
const OUTRO = "00000000-0000-0000-0000-000000000003";
const VIS = "00000000-0000-0000-0000-000000000004";
const LOTE = "30000000-0000-0000-0000-000000000001";
let db: PGlite;

// executa como `authenticated` (ou anon) com o usuário dado; sempre volta ao superuser
async function as<T>(uid: string, sql: string, role = "authenticated"): Promise<T[]> {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid}',false)`);
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec("reset role");
  }
}
const nota = async () => (await db.query<{ internal_note: string | null }>(`select internal_note from bulk_jobs where id = '${LOTE}'`)).rows[0].internal_note;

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
    insert into auth.users values ('${DONO}','d@x'),('${GESTOR}','g@x'),('${OUTRO}','o@x'),('${VIS}','v@x');
    insert into members values ('${DONO}','Dono','dono'),('${GESTOR}','Gestor','gestor'),('${OUTRO}','Outro','gestor'),('${VIS}','Vis','visualizador');
    insert into bulk_jobs(id,name,status,created_by) values ('${LOTE}','lote','done','${GESTOR}');
  `);
});

describe("0015 nota interna do lote", () => {
  it("lote antigo fica sem nota", async () => {
    expect(await nota()).toBeNull();
  });

  it("criador grava e lê a nota pela API (RLS)", async () => {
    const r = await as<{ internal_note: string }>(GESTOR, `update bulk_jobs set internal_note = 'Teste A' where id = '${LOTE}' returning internal_note`);
    expect(r).toEqual([{ internal_note: "Teste A" }]);
    expect(await as(GESTOR, `select internal_note from bulk_jobs where id = '${LOTE}'`)).toEqual([{ internal_note: "Teste A" }]);
  });

  it("dono grava e apaga (null) a nota de lote de outro", async () => {
    expect(await as(DONO, `update bulk_jobs set internal_note = 'do dono' where id = '${LOTE}' returning id`)).toHaveLength(1);
    expect(await nota()).toBe("do dono");
    expect(await as(DONO, `update bulk_jobs set internal_note = null where id = '${LOTE}' returning id`)).toHaveLength(1);
    expect(await nota()).toBeNull();
  });

  it("gestor que não criou o lote e visualizador não gravam", async () => {
    expect(await as(OUTRO, `update bulk_jobs set internal_note = 'x' where id = '${LOTE}' returning id`)).toHaveLength(0);
    expect(await as(VIS, `update bulk_jobs set internal_note = 'x' where id = '${LOTE}' returning id`)).toHaveLength(0);
    expect(await nota()).toBeNull();
  });

  it("anon não lê nem grava", async () => {
    await expect(as("", `select internal_note from bulk_jobs`, "anon")).rejects.toThrow(/permission denied/);
    await expect(as("", `update bulk_jobs set internal_note = 'x'`, "anon")).rejects.toThrow(/permission denied/);
  });

  it("aceita 280 caracteres e recusa 281 e texto em branco", async () => {
    await db.exec(`update bulk_jobs set internal_note = repeat('a', 280) where id = '${LOTE}'`);
    expect((await nota())?.length).toBe(280);
    await expect(db.exec(`update bulk_jobs set internal_note = repeat('a', 281) where id = '${LOTE}'`)).rejects.toThrow(/bulk_jobs_internal_note_check/);
    await expect(db.exec(`update bulk_jobs set internal_note = '   ' where id = '${LOTE}'`)).rejects.toThrow(/bulk_jobs_internal_note_check/);
    await expect(db.exec(`update bulk_jobs set internal_note = '' where id = '${LOTE}'`)).rejects.toThrow(/bulk_jobs_internal_note_check/);
  });

  it("rodar a migração de novo não quebra", async () => {
    await expect(db.exec(readFileSync("supabase/migrations/0015_fila_nota_interna.sql", "utf8"))).resolves.toBeDefined();
  });
});
