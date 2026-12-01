import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "gestor", allowedAccountIds: new Set<string>() },
  token: { token: "T", appSecret: undefined, fb: "act_123", currency: null } as unknown,
  graph: vi.fn(),
}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/meta/account-token", () => ({ accountToken: async () => st.token }));
vi.mock("@/lib/meta/client", async (orig) => ({ ...(await orig<typeof import("@/lib/meta/client")>()), graphPaged: st.graph }));

import { paginasAptas } from "@/app/(app)/paginas/actions";

const A = "00000000-0000-4000-8000-000000000001";

describe("paginasAptas", () => {
  beforeEach(() => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([A]) };
    st.token = { token: "T", appSecret: undefined, fb: "act_123", currency: null };
    st.graph.mockReset();
  });

  it("recusa id inválido e conta sem permissão sem chamar a Meta", async () => {
    expect(await paginasAptas("x")).toEqual({ ok: false, error: "Conta inválida." });
    st.me.allowedAccountIds = new Set();
    expect(await paginasAptas(A)).toEqual({ ok: false, error: "Sem permissão nesta conta." });
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("lê promote_pages da conta e devolve os ids", async () => {
    st.graph.mockResolvedValue([{ id: "111" }, { id: "222" }]);
    expect(await paginasAptas(A)).toEqual({ ok: true, ids: ["111", "222"] });
    expect(st.graph.mock.calls[0][1]).toBe("act_123/promote_pages");
  });

  it("erro do token ou da Meta vira mensagem", async () => {
    st.token = "A conta não tem conexão.";
    expect(await paginasAptas(A)).toEqual({ ok: false, error: "A conta não tem conexão." });
    st.token = { token: "T", appSecret: undefined, fb: "123", currency: null };
    st.graph.mockRejectedValue(new MetaError("x", 190, "auth", "x", undefined, undefined, "raw"));
    expect(await paginasAptas(A)).toEqual({ ok: false, error: expect.stringContaining("Token expirado") });
  });
});
