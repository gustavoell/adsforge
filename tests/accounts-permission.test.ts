import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const A1 = "30000000-0000-4000-8000-000000000001";
const A2 = "30000000-0000-4000-8000-000000000002";
const A3 = "30000000-0000-4000-8000-000000000003";

// fake graph: records the calls; one account responds with a Meta error
const st = vi.hoisted(() => ({
  role: "dono", accounts: [] as { id: string; name: string; nickname: string | null; fb_business_id: string | null }[],
  posts: [] as { path: string; params: unknown }[], failure: {} as Record<string, Error>, logs: [] as unknown[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: st.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async (x: unknown) => { st.logs.push(x); } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ in: async (_c: string, ids: string[]) => ({ data: st.accounts.filter((c) => ids.includes(c.id)) }) }) }) }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async (id: string) => ({ token: "TOKEN", appSecret: "S", fb: `act_9${id.slice(-1)}`, currency: "BRL" }),
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graph: async (_t: string, path: string, o: { method?: string; params?: unknown }) => {
    if (st.failure[path]) throw st.failure[path];
    st.posts.push({ path, params: o.params });
    return { success: true };
  },
  graphPaged: async (_t: string, path: string) =>
    path.endsWith("/business_users") ? [{ id: "111111", name: "Ana", email: "ana@x.com" }] : [{ id: "222222", name: "Robô" }],
}));

const { grantPermission, bmUsers } = await import("@/app/(app)/contas/permission-actions");

describe("Bulk permission grant", () => {
  beforeEach(() => {
    st.role = "dono"; st.posts = []; st.failure = {}; st.logs = [];
    st.accounts = [
      { id: A1, name: "Conta 1", nickname: null, fb_business_id: "777" },
      { id: A2, name: "Conta 2", nickname: "Apelido 2", fb_business_id: "777" },
      { id: A3, name: "Conta 3", nickname: null, fb_business_id: "888" },
    ];
  });

  it("lists people and system users of the accounts' BM", async () => {
    expect(await bmUsers([A1, A2])).toEqual({
      ok: true, bmId: "777",
      users: [{ id: "111111", name: "Ana", detail: "ana@x.com" }, { id: "222222", name: "Robô", detail: "Usuário do sistema" }],
    });
  });

  it("rejects non-owners, mixed BMs and accounts without a BM", async () => {
    st.role = "gestor";
    expect(await grantPermission({ accountIds: [A1], user: "111111", level: "admin" })).toEqual({ ok: false, error: "Só o dono pode liberar permissões." });
    st.role = "dono";
    expect(await bmUsers([A1, A3])).toMatchObject({ ok: false, error: expect.stringContaining("BMs diferentes") });
    st.accounts[0].fb_business_id = null;
    expect(await bmUsers([A1])).toMatchObject({ ok: false, error: expect.stringContaining("sincronize") });
    expect(st.posts).toEqual([]);
  });

  it("POST /act_{id}/assigned_users with user and tasks per account; one account's error becomes a Portuguese message and does not stop the others", async () => {
    st.failure["act_91/assigned_users"] = new MetaError("Meta 200: perm", 200, "permission", "x", undefined, undefined, "Permissions error");
    const r = await grantPermission({ accountIds: [A1, A2], user: "111111", level: "anunciante" });
    expect(r).toEqual({ ok: true, results: [
      { id: A1, name: "Conta 1", ok: false, error: "O Facebook recusou o acesso: faltam permissões no token ou o item não foi liberado para ele." },
      { id: A2, name: "Apelido 2", ok: true },
    ] });
    expect(st.posts).toEqual([{ path: "act_92/assigned_users", params: { user: "111111", tasks: ["ADVERTISE", "ANALYZE"] } }]);
    expect(st.logs).toMatchObject([{ action: "conta.liberar_permissao", result: "erro", detail: { total: 2, falhas: 1 } }]);
  });

  it("validates the user ID and the level", async () => {
    expect(await grantPermission({ accountIds: [A1], user: "abc", level: "admin" })).toMatchObject({ ok: false });
    expect(await grantPermission({ accountIds: [A1], user: "111111", level: "dono" as "admin" })).toMatchObject({ ok: false });
  });
});
