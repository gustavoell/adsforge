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

import { eligiblePages } from "@/app/(app)/paginas/actions";

const A = "00000000-0000-4000-8000-000000000001";

describe("eligiblePages", () => {
  beforeEach(() => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([A]) };
    st.token = { token: "T", appSecret: undefined, fb: "act_123", currency: null };
    st.graph.mockReset();
  });

  it("rejects an invalid id and an account without permission without calling Meta", async () => {
    expect(await eligiblePages("x")).toEqual({ ok: false, error: "Conta inválida." });
    st.me.allowedAccountIds = new Set();
    expect(await eligiblePages(A)).toEqual({ ok: false, error: "Sem permissão nesta conta." });
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("reads the account's promote_pages and returns the ids", async () => {
    st.graph.mockResolvedValue([{ id: "111" }, { id: "222" }]);
    expect(await eligiblePages(A)).toEqual({ ok: true, ids: ["111", "222"] });
    expect(st.graph.mock.calls[0][1]).toBe("act_123/promote_pages");
  });

  it("a token or Meta error becomes a message", async () => {
    st.token = "A conta não tem conexão.";
    expect(await eligiblePages(A)).toEqual({ ok: false, error: "A conta não tem conexão." });
    st.token = { token: "T", appSecret: undefined, fb: "123", currency: null };
    st.graph.mockRejectedValue(new MetaError("x", 190, "auth", "x", undefined, undefined, "raw"));
    expect(await eligiblePages(A)).toEqual({ ok: false, error: expect.stringContaining("Token expirado") });
  });
});
