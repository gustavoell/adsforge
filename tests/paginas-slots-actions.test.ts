import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const A1 = "28100000-0000-4000-8000-000000000001";
const A2 = "28100000-0000-4000-8000-000000000002";

// Meta e banco falsos: ads_volume responde por conta; pages guarda os updates feitos pelo cliente admin
const st = vi.hoisted(() => ({
  role: "dono",
  contas: [] as { id: string; name: string; nickname: string | null }[],
  volume: {} as Record<string, unknown[] | Error>,
  chamadas: [] as { path: string; params: Record<string, unknown>; token: string; opts: Record<string, unknown> }[],
  falhaApp: {} as Record<string, Error>,
  appsUsados: [] as string[], appsComFalha: [] as string[],
  pages: [] as { fb_page_id: string }[],
  updates: [] as { patch: Record<string, unknown>; fb: string }[],
  falhaUpdate: new Set<string>(),
  logs: [] as unknown[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: st.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async (x: unknown) => { st.logs.push(x); } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ not: () => ({ order: async () => ({ data: st.contas, error: null }) }) }) }) }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => ({
      update: (patch: Record<string, unknown>) => ({
        eq: async (_c: string, fb: string) => {
          if (st.falhaUpdate.has(fb)) return { error: { message: "x" }, count: null };
          st.updates.push({ patch, fb });
          return { error: null, count: st.pages.filter((p) => p.fb_page_id === fb).length };
        },
      }),
    }),
  }),
}));
// rodízio real (withAccountTokenFallback/withAppFallback): só o token da conta e a marcação de uso dos apps são falsos
const PROXY = vi.hoisted(() => ({ target: { protocol: "socks5", host: "proxy.exemplo", port: 1080 }, requireRemoteDns: true }));
const app = (n: number) => ({ id: `app${n}`, connectionId: "C1", label: `App ${n}`, appId: `${n}`, token: `TOKEN${n}`, appSecret: `S${n}`, isDefault: n === 1, lastUsedAt: null });
vi.mock("@/lib/meta/account-token", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/account-token")>()),
  accountToken: async (id: string) => ({ token: "TOKEN1", appSecret: "S1", fb: `act_9${id.slice(-1)}`, currency: "BRL", proxy: PROXY, candidates: [app(1), app(2)] }),
}));
vi.mock("@/lib/meta/connection-apps", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/connection-apps")>()),
  markAppUsed: async (_db: unknown, id: string) => { st.appsUsados.push(id); },
  markAppFailure: async (_db: unknown, id: string) => { st.appsComFalha.push(id); },
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graphPaged: async (token: string, path: string, params: Record<string, unknown>, opts: Record<string, unknown>) => {
    st.chamadas.push({ path, params, token, opts });
    if (st.falhaApp[`${path}|${token}`]) throw st.falhaApp[`${path}|${token}`];
    const r = st.volume[path];
    if (r instanceof Error) throw r;
    return r ?? [];
  },
}));

const { sincronizarSlots } = await import("@/app/(app)/paginas/actions");

describe("Sincronizar Slots", () => {
  beforeEach(() => {
    st.role = "dono"; st.chamadas = []; st.updates = []; st.logs = []; st.falhaUpdate = new Set();
    st.falhaApp = {}; st.appsUsados = []; st.appsComFalha = [];
    st.contas = [{ id: A1, name: "Conta 1", nickname: null }, { id: A2, name: "Conta 2", nickname: "Apelido 2" }];
    st.pages = [{ fb_page_id: "111" }, { fb_page_id: "222" }, { fb_page_id: "111" }];
    st.volume = {
      "act_91/ads_volume": [{ actor_id: "111", ads_running_or_in_review_count: 10, limit_on_ads_running_or_in_review: 250 }],
      "act_92/ads_volume": [
        { actor_id: "111", ads_running_or_in_review_count: 12, limit_on_ads_running_or_in_review: 250 },
        { actor_id: "999", ads_running_or_in_review_count: 5, limit_on_ads_running_or_in_review: 50 },
      ],
    };
  });

  it("só o dono sincroniza; os outros papéis não chamam a Meta nem gravam", async () => {
    for (const role of ["gestor", "visualizador"]) {
      st.role = role;
      expect(await sincronizarSlots()).toEqual({ ok: false, error: "Sem permissão" });
    }
    expect(st.chamadas).toEqual([]);
    expect(st.updates).toEqual([]);
  });

  it("pede o detalhamento por página com o limite em cada conta e grava só páginas que o AdsForge conhece", async () => {
    expect(await sincronizarSlots()).toEqual({ ok: true, paginas: 1, avisos: [] });
    expect(st.chamadas.map((c) => c.path)).toEqual(["act_91/ads_volume", "act_92/ads_volume"]);
    for (const c of st.chamadas) {
      expect(c.params).toMatchObject({ show_breakdown_by_actor: true, limit: 100 });
      expect(String(c.params.fields).split(",")).toEqual(expect.arrayContaining(["actor_id", "ads_running_or_in_review_count", "limit_on_ads_running_or_in_review"]));
    }
    // 111 com o par da conta que limita; 999 não está em pages (update sem linha, não conta); 222 não veio da Meta e fica como estava
    expect(st.updates).toEqual([
      { fb: "111", patch: { ads_running: 12, ads_limit: 250, ads_volume_synced_at: expect.any(String) } },
      { fb: "999", patch: { ads_running: 5, ads_limit: 50, ads_volume_synced_at: expect.any(String) } },
    ]);
    expect(st.logs).toEqual([expect.objectContaining({ action: "paginas.sincronizar_slots", result: "ok", detail: expect.objectContaining({ paginas: 1, falhas: 0 }) })]);
  });

  // AGENTS.md: chamada à Meta sempre pelo proxy da conexão (sem conexão direta) e, em auth/rate_limit, passa ao próximo app
  it("usa o proxy e o segredo do app da vez; com o 1º app expirado, lê a conta com o 2º", async () => {
    st.falhaApp["act_91/ads_volume|TOKEN1"] = new MetaError("x", 190, "auth", "Token expirado ou inválido.");
    expect(await sincronizarSlots()).toMatchObject({ ok: true, avisos: [] });
    expect(st.chamadas.map((c) => [c.path, c.token, c.opts.appSecret])).toEqual([
      ["act_91/ads_volume", "TOKEN1", "S1"],
      ["act_91/ads_volume", "TOKEN2", "S2"],
      ["act_92/ads_volume", "TOKEN1", "S1"],
    ]);
    for (const c of st.chamadas) expect(c.opts.proxy).toBe(PROXY);
    expect(st.appsComFalha).toEqual(["app1"]);
    expect(st.appsUsados).toEqual(["app2", "app1"]);
  });

  it("conta com erro na Meta vira aviso e não impede as outras", async () => {
    st.volume["act_91/ads_volume"] = new MetaError("x", 190, "auth", "Token expirado ou inválido.");
    const r = await sincronizarSlots();
    expect(r).toMatchObject({ ok: true, paginas: 1, avisos: [expect.stringMatching(/^Conta 1: /)] });
    expect(st.updates.map((u) => u.patch.ads_running)).toEqual([12, 5]);
  });

  it("todas as contas falhando devolve erro e não grava nada", async () => {
    const erro = new MetaError("x", 4, "rate_limit", "pausa");
    st.volume = { "act_91/ads_volume": erro, "act_92/ads_volume": erro };
    expect(await sincronizarSlots()).toMatchObject({ ok: false, error: expect.stringMatching(/^Conta 1: /) });
    expect(st.updates).toEqual([]);
    expect(st.logs).toEqual([expect.objectContaining({ result: "erro", detail: expect.objectContaining({ contas_com_erro: 2 }) })]);
  });

  it("gravação que falha em parte avisa quantas páginas não foram salvas, sem toast de sucesso puro", async () => {
    st.pages.push({ fb_page_id: "999" });
    st.falhaUpdate.add("999");
    const r = await sincronizarSlots();
    expect(r).toEqual({ ok: true, paginas: 1, avisos: ["1 página não foi salva; sincronize de novo."] });
    expect(st.logs).toEqual([expect.objectContaining({ result: "erro", detail: expect.objectContaining({ falhas: 1 }) })]);
  });
});
