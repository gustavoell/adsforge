import { beforeEach, describe, expect, it, vi } from "vitest";

const VIDEO = "31100000-0000-4000-8000-000000000001";
const IMG = "31100000-0000-4000-8000-000000000002";
const OTHER_VIDEO = "31100000-0000-4000-8000-000000000003";

// fake database: media by id; updates records the patch and the filters (.eq("kind", "video") keeps an image from getting a thumbnail)
const st = vi.hoisted(() => ({
  role: "gestor",
  media: {} as Record<string, { kind: string; status: string }>,
  updates: [] as { patch: Record<string, unknown>; filters: Record<string, string> }[],
  logs: [] as { action: string; result: string; detail: unknown }[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: st.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async (x: { action: string; result: string; detail: unknown }) => { st.logs.push(x); } }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => ({
      select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: async () => ({ data: st.media[id] ?? null, error: null }) }) }),
      update: (patch: Record<string, unknown>) => {
        const filters: Record<string, string> = {};
        const q = {
          eq: (c: string, v: string) => { filters[c] = v; return q; },
          select: async () => {
            st.updates.push({ patch, filters });
            const target = st.media[filters.id];
            return { data: target && target.kind === filters.kind ? [{ id: filters.id }] : [], error: null };
          },
        };
        return q;
      },
    }),
  }),
}));

const { setThumbnail } = await import("@/app/(app)/midia/actions");

describe("Set video thumbnail", () => {
  beforeEach(() => {
    st.role = "gestor"; st.updates = []; st.logs = [];
    st.media = { [VIDEO]: { kind: "video", status: "ready" }, [OTHER_VIDEO]: { kind: "video", status: "ready" }, [IMG]: { kind: "image", status: "ready" } };
  });

  it("manager sets a ready image as the video thumbnail and records it in the history", async () => {
    expect(await setThumbnail(VIDEO, IMG)).toEqual({ ok: true });
    expect(st.updates).toEqual([{ patch: { thumbnail_media_id: IMG }, filters: { id: VIDEO, kind: "video" } }]);
    expect(st.logs).toMatchObject([{ action: "midia.capa.definir", result: "ok", detail: { capa: IMG } }]);
  });

  it("removing saves null without checking an image", async () => {
    expect(await setThumbnail(VIDEO, null)).toEqual({ ok: true });
    expect(st.updates).toEqual([{ patch: { thumbnail_media_id: null }, filters: { id: VIDEO, kind: "video" } }]);
    expect(st.logs).toMatchObject([{ action: "midia.capa.remover", result: "ok" }]);
  });

  it("viewer does not set a thumbnail", async () => {
    st.role = "visualizador";
    await expect(setThumbnail(VIDEO, IMG)).rejects.toThrow("Sem permissão");
    expect(st.updates).toEqual([]);
  });

  it("rejects a video, an image not ready yet and an invalid id without saving", async () => {
    st.media[IMG].status = "processing";
    for (const [v, c] of [[VIDEO, OTHER_VIDEO], [VIDEO, IMG], ["x", IMG]] as const) expect((await setThumbnail(v, c)).ok).toBe(false);
    expect(st.updates).toEqual([]);
  });

  it("thumbnail on an image (no video with that id) fails and records an error", async () => {
    expect(await setThumbnail(IMG, IMG)).toEqual({ ok: false, error: "Não foi possível definir a capa." });
    expect(st.logs).toMatchObject([{ action: "midia.capa.definir", result: "erro" }]);
  });
});
