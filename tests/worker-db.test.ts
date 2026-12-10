import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

// Fake PostgREST with the bulk_items table in memory; without 0012, an update with the new columns is rejected entirely, as in Supabase
const NEW_COLUMNS = ["error_code", "error_subcode", "error_user_title", "error_user_msg", "error_raw"];
const fakeDb = vi.hoisted(() => ({ rejectCode: null as string | null, rows: [] as Record<string, unknown>[], updates: [] as Record<string, unknown>[] }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => {
      let patch: Record<string, unknown> = {};
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      const b = {
        update: (p: Record<string, unknown>) => { patch = p; fakeDb.updates.push(p); return b; },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b; },
        select: () => b,
        then: (ok: (r: unknown) => void) => {
          const newColumn = Object.keys(patch).find((k) => NEW_COLUMNS.includes(k));
          if (newColumn && fakeDb.rejectCode) return ok({ data: null, error: { code: fakeDb.rejectCode, message: `Could not find the '${newColumn}' column of 'bulk_items' in the schema cache` } });
          const hit = fakeDb.rows.filter((r) => filters.every((f) => f(r)));
          hit.forEach((r) => Object.assign(r, patch));
          return ok({ data: hit.map((r) => ({ id: r.id, job_id: r.job_id })), error: null });
        },
      };
      return b;
    },
  }),
}));

// fresh module on every test: the "database without 0012" shortcut lasts until the process restarts
async function load() {
  vi.resetModules();
  const m = await import("../worker/db");
  return { db: m.supabaseWorkerDb(), metaErrorDetail: m.metaErrorDetail };
}
const meta = new MetaError("x", 100, "invalid", "Orçamento baixo demais", 1487390, "Orçamento", "Invalid parameter");

describe("supabaseWorkerDb and migration 0012", () => {
  beforeEach(() => {
    fakeDb.rows = [{ id: "i1", job_id: "J1", claim_token: "t1", status: "running", parent_id: null }, { id: "i2", job_id: "J1", claim_token: null, status: "pending", parent_id: "i1" }];
    fakeDb.updates = [];
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it.each(["PGRST204", "42703"])("database without 0012 (%s): the failure is written without the detail and the next writes already skip it", async (code) => {
    fakeDb.rejectCode = code;
    const { db, metaErrorDetail } = await load();
    expect(await db.updateItem("i1", "t1", { status: "failed", error: "Orçamento baixo demais", error_kind: "outro", ...metaErrorDetail(meta) })).toBe(true);
    expect(fakeDb.rows[0]).toMatchObject({ status: "failed", error: "Orçamento baixo demais", error_kind: "outro" });
    expect(fakeDb.updates).toHaveLength(2); // the 1st was rejected
    await db.failDescendants("i1", "Item pai falhou", "cascata");
    expect(fakeDb.rows[1]).toMatchObject({ status: "failed", error: "Item pai falhou", error_kind: "cascata" });
    expect(fakeDb.updates).toHaveLength(4); // children of i1 and i2, without trying the columns again
    expect(fakeDb.updates.slice(1).some((p) => NEW_COLUMNS.some((k) => k in p))).toBe(false);
  });

  it("database with 0012 writes the detail in a single write; another kind of error propagates and doesn't enable the shortcut", async () => {
    fakeDb.rejectCode = "23514";
    const { db, metaErrorDetail } = await load();
    await expect(db.updateItem("i1", "t1", { status: "failed", error: "x", ...metaErrorDetail(meta) })).rejects.toThrow();
    fakeDb.rejectCode = null;
    fakeDb.updates = [];
    await db.updateItem("i1", "t1", { status: "failed", error: "Orçamento baixo demais", ...metaErrorDetail(meta) });
    expect(fakeDb.updates).toHaveLength(1);
    expect(fakeDb.rows[0]).toMatchObject({ error_code: 100, error_subcode: 1487390, error_user_title: "Orçamento", error_user_msg: "Orçamento baixo demais", error_raw: "Invalid parameter" });
    await db.failDescendants("i1", "Item pai falhou", "cascata");
    expect(fakeDb.rows[1]).toMatchObject({ status: "failed", error_code: null, error_raw: null });
  });
});
