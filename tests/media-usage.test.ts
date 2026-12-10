import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => { throw new Error("sem banco no teste"); } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => { throw new Error("sem banco no teste"); } }));

const { countUsage, firstUploads, uploadsAndUsage } = await import("@/app/(app)/midia/usage");

describe("countUsage", () => {
  it("counts one ad per row, repeated ids add up and null is ignored", () => {
    expect(countUsage([{ cid: "a" }, { cid: "b" }, { cid: "a" }, { cid: null }, { cid: "a" }])).toEqual({ a: 3, b: 1 });
  });
  it("no rows: empty", () => {
    expect(countUsage([])).toEqual({});
  });
});

describe("firstUploads", () => {
  it("keeps the oldest date of each media, in any order", () => {
    expect(firstUploads([
      { target_id: "a", created_at: "2026-11-29T18:31:49+00:00" },
      { target_id: "b", created_at: "2026-11-30T10:00:00+00:00" },
      { target_id: "a", created_at: "2026-11-20T08:00:00+00:00" },
      { target_id: "a", created_at: "2026-11-25T08:00:00+00:00" },
    ])).toEqual({ a: "2026-11-20T08:00:00+00:00", b: "2026-11-30T10:00:00+00:00" });
  });
});

describe("uploadsAndUsage", () => {
  it("without ids it does not query the database", async () => {
    await expect(uploadsAndUsage([])).resolves.toEqual({ uploadedAt: {}, usage: {} });
  });
});
