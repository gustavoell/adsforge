import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import type { BulkConfig } from "@/lib/bulk/schema";

const C = "00000000-0000-4000-8000-00000000000c", JOB = "00000000-0000-4000-8000-0000000000f1";
const cfg = {
  accounts: [{ adAccountId: C, pageId: "111" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: ["a", "b"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 5,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C", adset: "", ad: "" }, activateOnPublish: false,
} satisfies BulkConfig;

const s = vi.hoisted(() => ({
  volume: (async () => []) as () => Promise<unknown[]>,
  naFila: 0,
  filtrosFila: [] as unknown[][],
  locks: 0,
  inseridos: 0,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/bulk/ctx", () => ({
  loadCtx: async () => ({
    accountNames: { [C]: "Conta C" }, accountCurrencies: { [C]: "BRL" }, accountTimezones: { [C]: "America/Sao_Paulo" },
    creativeNames: { a: "A", b: "B" }, now: new Date("2026-01-01T12:00:00Z"), pageNames: { "111": "Loja X" },
  }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => ({ token: "t", appSecret: undefined, fb: "act_1", currency: "BRL", proxy: null }),
  withAccountTokenFallback: (t: { token: string }, fn: (c: unknown) => unknown) => fn({ token: t.token, appSecret: undefined, proxy: null }),
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graphPaged: async (_t: string, path: string, params: Record<string, unknown>) => {
    expect(path).toBe("act_1/ads_volume");
    expect(params.show_breakdown_by_actor).toBe(true);
    return s.volume();
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const linhas: Record<string, Record<string, unknown>[]> = {
        bulk_jobs: [{ id: JOB, status: "draft", config: cfg }],
        ad_accounts: [{ id: C, name: "Conta C", connection_id: "cn", status: "ativa", archived: false }],
      };
      let atualizando = false;
      const b = {
        select: () => b, in: () => b, eq: () => b, is: () => b,
        update: (v: { status?: string }) => { atualizando = true; if (v.status === "publishing") s.locks++; return b; },
        maybeSingle: async () => ({ data: (linhas[tabela] ?? [])[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => ok({ data: atualizando ? [{ id: JOB }] : (linhas[tabela] ?? []), error: null }),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => {
      const filtros: unknown[] = [];
      const b = {
        select: (...a: unknown[]) => { filtros.push(["select", ...a]); return b; },
        eq: (...a: unknown[]) => { filtros.push(["eq", ...a]); return b; },
        in: (...a: unknown[]) => { filtros.push(["in", ...a]); return b; },
        neq: (...a: unknown[]) => { filtros.push(["neq", ...a]); return b; },
        is: (...a: unknown[]) => { filtros.push(["is", ...a]); return b; },
        insert: async (r: unknown[]) => { s.inseridos += r.length; return { error: null }; },
        then: (ok: (r: unknown) => void) => { s.filtrosFila.push(filtros); return ok({ count: s.naFila, error: null }); },
      };
      return b;
    },
  }),
}));

const { publishJob } = await import("@/app/(app)/criar-campanha/actions");

const ativando = { activateOnPublish: true, confirmActivate: true };
const vol = (running: number, limit: number) => async () => [{ actor_id: "111", ads_running_or_in_review_count: running, limit_on_ads_running_or_in_review: limit }];
beforeEach(() => { s.naFila = 0; s.filtrosFila.length = 0; s.locks = 0; s.inseridos = 0; });

// o plano cria 10 anúncios (2 criativos x 5) na página 111
describe("publishJob: limite de anúncios por página antes de enfileirar", () => {
  it("acima do limite: recusa sem travar o rascunho nem gravar itens", async () => {
    s.volume = vol(240, 250);
    s.naFila = 1;
    expect(await publishJob(JOB, ativando)).toEqual({
      ok: false, error: "Página Loja X: 240 em veiculação/análise + 1 na fila + 10 novos excede o limite de 250.",
    });
    expect(s.locks).toBe(0);
    expect(s.inseridos).toBe(0);
  });
  it("criando pausados (não contam no limite da Meta): publica mesmo acima do limite, com aviso", async () => {
    s.volume = vol(245, 250);
    expect(await publishJob(JOB, { activateOnPublish: false })).toEqual({
      ok: true, avisos: ["Página Loja X: 245 em veiculação/análise + 0 na fila + 10 novos = 255 de 250. Os anúncios serão criados pausados e só contam no limite ao ativar."],
    });
    expect(s.inseridos).toBe(12);
  });
  it("a fila conta só anúncios ativos ainda não criados desta página, de lotes não cancelados nem na lixeira", async () => {
    s.volume = vol(0, 250);
    await publishJob(JOB, ativando);
    expect(s.filtrosFila).toEqual([[
      ["select", "id,bulk_jobs!inner(id)", { count: "exact", head: true }],
      ["eq", "level", "ad"], ["in", "status", ["pending", "running"]], ["eq", "payload->>pageId", "111"],
      ["eq", "payload->>status", "ACTIVE"], ["is", "fb_id", null],
      ["neq", "bulk_jobs.status", "canceled"], ["is", "bulk_jobs.deleted_at", null],
    ]]);
  });
  it("perto do limite: publica e devolve o aviso", async () => {
    s.volume = vol(190, 250);
    expect(await publishJob(JOB, ativando)).toEqual({
      ok: true, avisos: ["Página Loja X: 190 em veiculação/análise + 0 na fila + 10 novos = 200 de 250 (80% do limite)."],
    });
    expect(s.locks).toBe(1);
    expect(s.inseridos).toBe(12); // campanha + conjunto + 10 anúncios
  });
  it("longe do limite: publica sem aviso", async () => {
    s.volume = vol(10, 250);
    expect(await publishJob(JOB, ativando)).toEqual({ ok: true });
  });
  it("a Meta falhou ao responder o volume: publica mesmo assim, avisando que não verificou", async () => {
    s.volume = async () => { throw new MetaError("x", 10, "permission", "x", undefined, undefined, "Permission denied"); };
    const r = await publishJob(JOB, ativando);
    expect(r).toEqual({ ok: true, avisos: [expect.stringMatching(/^Conta Conta C: não foi possível verificar o limite de anúncios/)] });
    expect(s.inseridos).toBe(12);
  });
});
