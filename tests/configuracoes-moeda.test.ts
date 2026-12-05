import { beforeEach, describe, expect, it, vi } from "vitest";

// banco falso: guarda o que o upsert de member_settings gravou
const banco = vi.hoisted(() => ({ gravado: [] as Record<string, unknown>[] }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "gestor", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ upsert: async (row: Record<string, unknown>) => { banco.gravado.push(row); return { error: null }; } }),
  }),
}));

const { salvarPreferencias } = await import("@/app/(app)/configuracoes/actions");

describe("salvarPreferencias: Moeda Padrão", () => {
  beforeEach(() => { banco.gravado = []; });

  it("grava a moeda escolhida e volta para sem moeda padrão (null), sem mexer nos outros campos", async () => {
    expect(await salvarPreferencias({ currency: "EUR" })).toEqual({ ok: true });
    expect(await salvarPreferencias({ currency: null })).toEqual({ ok: true });
    expect(banco.gravado.map((r) => r.currency)).toEqual(["EUR", null]);
    expect(banco.gravado[1]).not.toHaveProperty("timezone");
    expect(banco.gravado[1]).not.toHaveProperty("catalog_image_id");
  });
});
