import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const A1 = "30000000-0000-4000-8000-000000000001";
const A2 = "30000000-0000-4000-8000-000000000002";
const A3 = "30000000-0000-4000-8000-000000000003";

// graph falso: guarda as chamadas; uma conta responde com erro da Meta
const st = vi.hoisted(() => ({
  role: "dono", contas: [] as { id: string; name: string; nickname: string | null; fb_business_id: string | null }[],
  posts: [] as { path: string; params: unknown }[], falha: {} as Record<string, Error>, logs: [] as unknown[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: st.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async (x: unknown) => { st.logs.push(x); } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ in: async (_c: string, ids: string[]) => ({ data: st.contas.filter((c) => ids.includes(c.id)) }) }) }) }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async (id: string) => ({ token: "TOKEN", appSecret: "S", fb: `act_9${id.slice(-1)}`, currency: "BRL" }),
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graph: async (_t: string, path: string, o: { method?: string; params?: unknown }) => {
    if (st.falha[path]) throw st.falha[path];
    st.posts.push({ path, params: o.params });
    return { success: true };
  },
  graphPaged: async (_t: string, path: string) =>
    path.endsWith("/business_users") ? [{ id: "111111", name: "Ana", email: "ana@x.com" }] : [{ id: "222222", name: "Robô" }],
}));

const { liberarPermissao, usuariosDaBM } = await import("@/app/(app)/contas/permissao-actions");

describe("Liberar permissão em massa", () => {
  beforeEach(() => {
    st.role = "dono"; st.posts = []; st.falha = {}; st.logs = [];
    st.contas = [
      { id: A1, name: "Conta 1", nickname: null, fb_business_id: "777" },
      { id: A2, name: "Conta 2", nickname: "Apelido 2", fb_business_id: "777" },
      { id: A3, name: "Conta 3", nickname: null, fb_business_id: "888" },
    ];
  });

  it("lista pessoas e usuários do sistema da BM das contas", async () => {
    expect(await usuariosDaBM([A1, A2])).toEqual({
      ok: true, bmId: "777",
      usuarios: [{ id: "111111", nome: "Ana", detalhe: "ana@x.com" }, { id: "222222", nome: "Robô", detalhe: "Usuário do sistema" }],
    });
  });

  it("recusa quem não é dono, BMs misturadas e conta sem BM", async () => {
    st.role = "gestor";
    expect(await liberarPermissao({ accountIds: [A1], user: "111111", nivel: "admin" })).toEqual({ ok: false, error: "Só o dono pode liberar permissões." });
    st.role = "dono";
    expect(await usuariosDaBM([A1, A3])).toMatchObject({ ok: false, error: expect.stringContaining("BMs diferentes") });
    st.contas[0].fb_business_id = null;
    expect(await usuariosDaBM([A1])).toMatchObject({ ok: false, error: expect.stringContaining("sincronize") });
    expect(st.posts).toEqual([]);
  });

  it("POST /act_{id}/assigned_users com user e tasks por conta; erro de uma vira mensagem em português e não para as outras", async () => {
    st.falha["act_91/assigned_users"] = new MetaError("Meta 200: perm", 200, "permission", "x", undefined, undefined, "Permissions error");
    const r = await liberarPermissao({ accountIds: [A1, A2], user: "111111", nivel: "anunciante" });
    expect(r).toEqual({ ok: true, resultados: [
      { id: A1, nome: "Conta 1", ok: false, erro: "O Facebook recusou o acesso: faltam permissões no token ou o item não foi liberado para ele." },
      { id: A2, nome: "Apelido 2", ok: true },
    ] });
    expect(st.posts).toEqual([{ path: "act_92/assigned_users", params: { user: "111111", tasks: ["ADVERTISE", "ANALYZE"] } }]);
    expect(st.logs).toMatchObject([{ action: "conta.liberar_permissao", result: "erro", detail: { total: 2, falhas: 1 } }]);
  });

  it("valida o ID do usuário e o nível", async () => {
    expect(await liberarPermissao({ accountIds: [A1], user: "abc", nivel: "admin" })).toMatchObject({ ok: false });
    expect(await liberarPermissao({ accountIds: [A1], user: "111111", nivel: "dono" as "admin" })).toMatchObject({ ok: false });
  });
});
