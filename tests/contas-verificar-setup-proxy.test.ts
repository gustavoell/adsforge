import { beforeEach, describe, expect, it, vi } from "vitest";

const A1 = "10100000-0000-4000-8000-000000000001";

// Meta e banco falsos: o token da conta traz o proxy da conexão; graph registra as opções de cada chamada
const st = vi.hoisted(() => ({
  proxy: null as unknown,
  graphReal: false,
  chamadas: [] as { path: string; opts: Record<string, unknown> }[],
  updates: [] as Record<string, unknown>[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "gestor", allowedAccountIds: null }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/auth/permissions", () => ({ canView: () => true, canAct: () => true }));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => ({ token: "TOKEN1", appSecret: "S1", fb: "act_91", currency: "BRL", proxy: st.proxy, candidates: [] }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => Object.assign(Promise.resolve({ count: 2, data: null, error: null }), { maybeSingle: async () => ({ data: { connection_id: "C1" }, error: null }) }),
      }),
    }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({ from: () => ({ update: (patch: Record<string, unknown>) => ({ eq: async () => { st.updates.push(patch); return { error: null }; } }) }) }),
}));
vi.mock("@/lib/meta/client", async (orig) => {
  const real = await orig<typeof import("@/lib/meta/client")>();
  return {
    ...real,
    graph: async (token: string, path: string, opts: Record<string, unknown>) => {
      if (st.graphReal) return real.graph(token, path, opts as Parameters<typeof real.graph>[2]);
      st.chamadas.push({ path, opts });
      return path.endsWith("/adspixels") ? { data: [{ id: "px" }] } : { account_status: 1, currency: "BRL" };
    },
  };
});

const { verificarSetup } = await import("@/app/(app)/contas/ferramentas-actions");

describe("Verificar setup pelo proxy da conexão", () => {
  beforeEach(() => {
    st.proxy = { target: { protocol: "socks5", host: "proxy.exemplo", port: 1080 }, requireRemoteDns: true };
    st.graphReal = false; st.chamadas = []; st.updates = [];
    vi.unstubAllGlobals();
  });

  it("as chamadas da conta e dos pixels levam o proxy da conexão", async () => {
    const r = await verificarSetup(A1);
    expect(r.ok).toBe(true);
    expect(st.chamadas.map((c) => c.path).sort()).toEqual(["act_91", "act_91/adspixels"]);
    for (const c of st.chamadas) expect(c.opts.proxy).toBe(st.proxy);
  });

  it("com o proxy bloqueado, falha fechado: nada sai pela conexão direta e nada é gravado", async () => {
    st.proxy = { blocked: "Proxy desta conexão indisponível; chamada bloqueada." };
    st.graphReal = true;
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const r = await verificarSetup(A1);
    expect(r).toEqual({ ok: false, error: "Proxy desta conexão indisponível; chamada bloqueada." });
    expect(fetch).not.toHaveBeenCalled();
    expect(st.updates).toEqual([]);
  });
});
