import { beforeEach, describe, expect, it, vi } from "vitest";

// fake Supabase client: bulk_items returns at most 1000 rows at a time, like PostgREST, and without 0012 rejects the new columns
const db = vi.hoisted(() => ({ has0012: false, items: [] as Record<string, unknown>[], selects: [] as string[] }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      let cols = "", start = 0, end = Infinity;
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      const b = {
        select: (c: string) => { cols = c; if (table === "bulk_items") db.selects.push(c); return b; },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
        in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b; },
        order: () => b,
        range: (a: number, z: number) => { start = a; end = z; return b; },
        overrideTypes: () => b,
        then: (ok: (r: unknown) => void) => {
          if (table !== "bulk_items") return ok({ data: [], error: null });
          if (!db.has0012 && cols.includes("error_code")) return ok({ data: null, error: { code: "42703", message: "column bulk_items.error_code does not exist" } });
          const rows = db.items.filter((r) => filters.every((f) => f(r)));
          return ok({ data: rows.slice(start, Math.min(end + 1, start + 1000)), error: null });
        },
      };
      return b;
    },
  }),
}));

const J = "00000000-0000-4000-8000-000000000001";
const item = (n: number, status: string) => ({
  id: `i${n}`, job_id: J, seq: n, level: "ad", name: `anúncio ${n}`, status, error: status === "failed" ? "Ruim" : null, error_kind: null,
  ad_account_id: "A1", parent_id: null, fb_id: null, started_at: null, attempts: 0,
});
// fresh module on each test: the "database without 0012" shortcut lasts until the server restarts
async function load() {
  vi.resetModules();
  return import("@/app/(app)/fila/actions");
}

describe("queue items in pages", () => {
  // 2500 items; the failures come after item 1000, where the old cutoff hid them
  beforeEach(() => {
    db.items = Array.from({ length: 2500 }, (_, n) => item(n, n >= 2400 ? "failed" : "done"));
    db.selects = [];
  });

  it("jobItems reads the whole job; without 0012 it tries the new columns only once", async () => {
    db.has0012 = false;
    const { jobItems } = await load();
    const r = await jobItems(J);
    if (!r.ok) throw new Error(r.error);
    expect(r.items).toHaveLength(2500);
    expect(r.items.filter((i) => i.status === "failed")).toHaveLength(100);
    expect(db.selects.filter((c) => c.includes("error_code"))).toHaveLength(1);
    db.selects = [];
    expect((await jobItems(J)).ok).toBe(true);
    expect(db.selects).toHaveLength(3); // 3 pages, none with the 0012 columns
    expect(db.selects.some((c) => c.includes("error_code"))).toBe(false);
  });

  it("with 0012 the error detail comes along, in the same read", async () => {
    db.has0012 = true;
    Object.assign(db.items[2499], { error_code: 100, error_subcode: 33, error_raw: "Invalid parameter" });
    const { jobItems } = await load();
    const r = await jobItems(J);
    if (!r.ok) throw new Error(r.error);
    expect(r.items[2499]).toMatchObject({ code: 100, subcode: 33, raw: "Invalid parameter" });
    expect(db.selects).toHaveLength(3);
  });

  it("itemsForExport paginates and, with failuresOnly, returns only failures", async () => {
    db.has0012 = true;
    const { itemsForExport } = await load();
    const all = await itemsForExport([J]);
    if (!all.ok) throw new Error(all.error);
    expect(all.items).toHaveLength(2500);
    const failures = await itemsForExport([J], true);
    if (!failures.ok) throw new Error(failures.error);
    expect(failures.items.map((i) => i.status)).toEqual(Array(100).fill("failed"));
  });
});
