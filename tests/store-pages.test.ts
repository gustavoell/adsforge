import { describe, expect, it, vi } from "vitest";

// fake database without migration 0020: upsert with category fails like PostgREST (PGRST204)
const fakeDb = vi.hoisted(() => ({ attempts: [] as Record<string, unknown>[][], hasCategoryColumn: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => ({
      upsert: async (rows: Record<string, unknown>[]) => {
        fakeDb.attempts.push(rows);
        const hasCategory = rows.some((r) => "category" in r);
        return hasCategory && !fakeDb.hasCategoryColumn ? { data: null, error: { code: "PGRST204", message: "Could not find the 'category' column" } } : { data: null, error: null };
      },
    }),
  }),
}));

const { supabaseStore } = await import("@/lib/meta/store");
const page = { fb_page_id: "1", name: "Loja", picture_url: null, ig_account_id: null, ig_username: null, can_advertise: true, category: "Shopping & Retail" };

describe("savePages without migration 0020", () => {
  it("missing column: retries without category and does not try it again on later calls", async () => {
    const db = supabaseStore();
    await db.savePages("c1", [page]);
    expect(fakeDb.attempts.map((t) => "category" in t[0])).toEqual([true, false]);
    expect(fakeDb.attempts[1][0]).toMatchObject({ fb_page_id: "1", connection_id: "c1" });
    await db.savePages("c1", [page]);
    expect(fakeDb.attempts.map((t) => "category" in t[0])).toEqual([true, false, false]);
  });
});
