import { beforeEach, describe, expect, it, vi } from "vitest";

// banco falso: um lote do usuário U1; guarda o que o update gravou
const banco = vi.hoisted(() => ({ role: "dono", lote: null as Record<string, unknown> | null, gravado: [] as unknown[], erroUpdate: false }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: banco.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null;
      const b = {
        select: () => b,
        eq: () => b,
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        maybeSingle: async () => ({ data: banco.lote, error: null }),
        then: (ok: (r: unknown) => void) => {
          if (banco.erroUpdate) return ok({ data: null, error: { message: "check violation" } });
          banco.gravado.push(patch);
          return ok({ data: [{ id: banco.lote?.id }], error: null });
        },
      };
      return b;
    },
  }),
}));

const { salvarNota } = await import("@/app/(app)/fila/actions");
const J = "00000000-0000-4000-8000-000000000001";

describe("salvarNota", () => {
  beforeEach(() => {
    banco.role = "dono";
    banco.lote = { id: J, status: "done", created_by: "U1", publishing_at: null, deleted_at: null };
    banco.gravado = [];
    banco.erroUpdate = false;
  });

  it("grava a nota sem os espaços das pontas", async () => {
    expect(await salvarNota(J, "  Teste A  ")).toEqual({ ok: true });
    expect(banco.gravado).toEqual([{ internal_note: "Teste A" }]);
  });

  it("texto vazio ou nulo remove a nota", async () => {
    expect((await salvarNota(J, "   ")).ok).toBe(true);
    expect((await salvarNota(J, null)).ok).toBe(true);
    expect(banco.gravado).toEqual([{ internal_note: null }, { internal_note: null }]);
  });

  it("recusa mais de 280 caracteres sem gravar", async () => {
    expect((await salvarNota(J, "x".repeat(280))).ok).toBe(true);
    const r = await salvarNota(J, "x".repeat(281));
    expect(r.ok).toBe(false);
    expect(banco.gravado).toHaveLength(1);
  });

  it("visualizador, gestor que não criou e lote na lixeira são recusados", async () => {
    banco.role = "visualizador";
    expect((await salvarNota(J, "a")).ok).toBe(false);
    banco.role = "gestor";
    banco.lote = { ...banco.lote!, created_by: "OUTRO" };
    expect((await salvarNota(J, "a")).ok).toBe(false);
    banco.role = "dono";
    banco.lote = { ...banco.lote!, deleted_at: "2026-12-01T00:00:00Z" };
    expect(await salvarNota(J, "a")).toEqual({ ok: false, error: "Este lote está na lixeira. Restaure-o para continuar." });
    expect(banco.gravado).toHaveLength(0);
  });

  it("erro do banco vira a mensagem da referência", async () => {
    banco.erroUpdate = true;
    expect(await salvarNota(J, "a")).toEqual({ ok: false, error: "Não foi possível salvar a nota interna" });
  });
});
