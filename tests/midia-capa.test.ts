import { beforeEach, describe, expect, it, vi } from "vitest";

const VIDEO = "31100000-0000-4000-8000-000000000001";
const IMG = "31100000-0000-4000-8000-000000000002";
const OUTRO_VIDEO = "31100000-0000-4000-8000-000000000003";

// banco falso: media por id; updates guarda o patch e os filtros (o .eq("kind", "video") protege a imagem de receber capa)
const st = vi.hoisted(() => ({
  role: "gestor",
  media: {} as Record<string, { kind: string; status: string }>,
  updates: [] as { patch: Record<string, unknown>; filtros: Record<string, string> }[],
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
        const filtros: Record<string, string> = {};
        const q = {
          eq: (c: string, v: string) => { filtros[c] = v; return q; },
          select: async () => {
            st.updates.push({ patch, filtros });
            const alvo = st.media[filtros.id];
            return { data: alvo && alvo.kind === filtros.kind ? [{ id: filtros.id }] : [], error: null };
          },
        };
        return q;
      },
    }),
  }),
}));

const { definirCapa } = await import("@/app/(app)/midia/actions");

describe("Definir capa do vídeo", () => {
  beforeEach(() => {
    st.role = "gestor"; st.updates = []; st.logs = [];
    st.media = { [VIDEO]: { kind: "video", status: "ready" }, [OUTRO_VIDEO]: { kind: "video", status: "ready" }, [IMG]: { kind: "image", status: "ready" } };
  });

  it("gestor define uma imagem pronta como capa do vídeo e registra no histórico", async () => {
    expect(await definirCapa(VIDEO, IMG)).toEqual({ ok: true });
    expect(st.updates).toEqual([{ patch: { thumbnail_media_id: IMG }, filtros: { id: VIDEO, kind: "video" } }]);
    expect(st.logs).toMatchObject([{ action: "midia.capa.definir", result: "ok", detail: { capa: IMG } }]);
  });

  it("remover grava null sem conferir imagem", async () => {
    expect(await definirCapa(VIDEO, null)).toEqual({ ok: true });
    expect(st.updates).toEqual([{ patch: { thumbnail_media_id: null }, filtros: { id: VIDEO, kind: "video" } }]);
    expect(st.logs).toMatchObject([{ action: "midia.capa.remover", result: "ok" }]);
  });

  it("visualizador não define capa", async () => {
    st.role = "visualizador";
    await expect(definirCapa(VIDEO, IMG)).rejects.toThrow("Sem permissão");
    expect(st.updates).toEqual([]);
  });

  it("recusa vídeo, imagem ainda não pronta e id inválido sem gravar", async () => {
    st.media[IMG].status = "processing";
    for (const [v, c] of [[VIDEO, OUTRO_VIDEO], [VIDEO, IMG], ["x", IMG]] as const) expect((await definirCapa(v, c)).ok).toBe(false);
    expect(st.updates).toEqual([]);
  });

  it("capa numa imagem (nenhum vídeo com o id) falha e registra erro", async () => {
    expect(await definirCapa(IMG, IMG)).toEqual({ ok: false, error: "Não foi possível definir a capa." });
    expect(st.logs).toMatchObject([{ action: "midia.capa.definir", result: "erro" }]);
  });
});
