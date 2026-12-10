import { beforeEach, describe, expect, it, vi } from "vitest";

// fake database: records what the member_settings upsert wrote
const db = vi.hoisted(() => ({ written: [] as Record<string, unknown>[] }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "gestor", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ upsert: async (row: Record<string, unknown>) => { db.written.push(row); return { error: null }; } }),
  }),
}));

const { savePreferences } = await import("@/app/(app)/configuracoes/actions");

describe("savePreferences: Default Currency", () => {
  beforeEach(() => { db.written = []; });

  it("saves the chosen currency and goes back to no default currency (null), without touching other fields", async () => {
    expect(await savePreferences({ currency: "EUR" })).toEqual({ ok: true });
    expect(await savePreferences({ currency: null })).toEqual({ ok: true });
    expect(db.written.map((r) => r.currency)).toEqual(["EUR", null]);
    expect(db.written[1]).not.toHaveProperty("timezone");
    expect(db.written[1]).not.toHaveProperty("catalog_image_id");
  });
});
