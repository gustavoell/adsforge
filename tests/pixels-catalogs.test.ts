import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

// one profile, one BM; listCatalogs returns catalogs without pixels read (Meta rejected the field in the list)
const st = vi.hoisted(() => ({ catalogs: [] as unknown[], edge: {} as Record<string, unknown>, calls: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "gestor", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ order: async () => ({ data: [{ id: "c1", name: "Perfil" }], error: null }) }) }) }),
}));
vi.mock("@/lib/meta/catalogs", () => ({
  connectionAuth: async () => ({ token: "TOKEN", appSecret: "S" }),
  listBusinesses: async () => [{ id: "bm1", name: "BM" }],
  listCatalogs: async () => structuredClone(st.catalogs),
}));
vi.mock("@/lib/meta/pixels", () => ({ graphIds: async () => ({}) }));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graphPaged: async (_t: string, path: string) => {
    st.calls.push(path);
    const v = st.edge[path];
    if (v instanceof Error) throw v;
    return v;
  },
}));

const { profileCatalogs } = await import("@/app/(app)/pixels/actions");
const cat = (id: string, extra = {}) => ({ id, name: id, bmId: "bm1", bmName: "BM", products: 1, ...extra });

describe("profileCatalogs: pixel of each catalog", () => {
  beforeEach(() => { st.calls = []; });

  it("reads external_event_sources of each catalog without pixels; an error leaves it unread", async () => {
    st.catalogs = [cat("k1"), cat("k2"), cat("k3"), cat("k4", { pixels: [{ id: "px9", name: "Já lido" }] })];
    st.edge = {
      "k1/external_event_sources": [{ id: "px1", name: "Pixel Loja" }],
      "k2/external_event_sources": [],
      "k3/external_event_sources": new MetaError("sem permissão", 200, "permission", "sem permissão"),
    };
    const r = await profileCatalogs();
    if (!r.ok) throw new Error(r.error);
    const px = Object.fromEntries(r.catalogs.map((c) => [c.id, c.pixels]));
    expect(px.k1).toEqual([{ id: "px1", name: "Pixel Loja" }]);
    expect(px.k2).toEqual([]);
    expect(px.k3).toBeUndefined();
    expect(px.k4).toEqual([{ id: "px9", name: "Já lido" }]);
    expect(st.calls.sort()).toEqual(["k1/external_event_sources", "k2/external_event_sources", "k3/external_event_sources"]);
  });
});
