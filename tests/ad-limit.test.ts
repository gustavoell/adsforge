import { describe, expect, it } from "vitest";
import { evaluateLimit, newAdsPerPage, checkAdLimits, type AdLimitDeps } from "@/lib/bulk/ad-limit";
import { MetaError } from "@/lib/meta/client";
import type { PlannedItem } from "@/lib/bulk/expand";

describe("evaluateLimit", () => {
  const statusOf = (current: number, pending: number, added: number, limit: number | null) => evaluateLimit({ current, pending, added, limit }).status;

  it("below 80% passes; exactly 80% already warns", () => {
    expect(statusOf(150, 0, 49, 250)).toBe("ok"); // 199/250
    expect(statusOf(150, 0, 50, 250)).toBe("aviso"); // 200/250 = 80%
    expect(statusOf(27, 0, 0, 35)).toBe("ok");
    expect(statusOf(28, 0, 0, 35)).toBe("aviso"); // 0.8 * 35 in floating point gives 28.000000000000004
  });
  it("exactly at the limit still publishes (with a notice); one above blocks", () => {
    expect(statusOf(200, 0, 50, 250)).toBe("aviso");
    expect(statusOf(200, 0, 51, 250)).toBe("bloqueio");
  });
  it("the queue counts: what is queued and the new ones add to the Meta usage", () => {
    expect(evaluateLimit({ current: 240, pending: 30, added: 50, limit: 250 })).toEqual({ status: "bloqueio", total: 320, limit: 250 });
    expect(statusOf(100, 101, 0, 250)).toBe("aviso");
  });
  it("unknown (null) or 0 limit never blocks", () => {
    expect(statusOf(5000, 10, 300, null)).toBe("ok");
    expect(statusOf(5000, 10, 300, 0)).toBe("ok");
  });
});

describe("newAdsPerPage", () => {
  it("counts only ads, per page", () => {
    const it = (level: PlannedItem["level"], pageId?: string): PlannedItem => ({ key: Math.random().toString(), level, adAccountId: "a", name: "", payload: pageId ? { pageId } : {} });
    expect(newAdsPerPage([it("campaign"), it("adset"), it("ad", "1"), it("ad", "1"), it("ad", "2"), it("ad", "")])).toEqual(new Map([["1", 2], ["2", 1]]));
  });
});

describe("checkAdLimits", () => {
  const row = (actor: string, running: number, limit: number) => ({ actor_id: actor, ads_running_or_in_review_count: running, limit_on_ads_running_or_in_review: limit });
  const base = (o: Partial<AdLimitDeps> = {}): AdLimitDeps => ({
    accounts: [{ id: "c1", name: "Conta 1" }],
    newAds: new Map([["111", 50]]),
    pageNames: { "111": "Loja X" },
    readVolume: async () => [row("111", 240, 250)],
    countPending: async () => new Map([["111", 30]]),
    activate: true,
    ...o,
  });

  it("blocks with the sum of usage, queue and new ones", async () => {
    expect(await checkAdLimits(base())).toEqual({
      blocks: ["Página Loja X: 240 em veiculação/análise + 30 na fila + 50 novos excede o limite de 250."], warnings: [],
    });
  });
  it("above 80% only warns", async () => {
    expect(await checkAdLimits(base({ readVolume: async () => [row("111", 140, 250)] }))).toEqual({
      blocks: [], warnings: ["Página Loja X: 140 em veiculação/análise + 30 na fila + 50 novos = 220 de 250 (88% do limite)."],
    });
  });
  it("new ads from every account add up toward the page limit; the tightest limit among the accounts applies", async () => {
    const r = await checkAdLimits(base({
      accounts: [{ id: "c1", name: "Conta 1" }, { id: "c2", name: "Conta 2" }],
      newAds: new Map([["111", 10]]),
      countPending: async () => new Map(),
      readVolume: async (id) => (id === "c1" ? [row("111", 90, 250)] : [{ ...row("111", 90, 250), ad_limit_set_by_page_admin: 95, ads_running_or_in_review_count_subject_to_limit_set_by_page: 90 }]),
    }));
    expect(r.blocks).toEqual(["Página Loja X: 90 em veiculação/análise + 0 na fila + 10 novos excede o limite de 95."]);
  });
  it("Meta failure (rate limit) does not block: warns that it did not check", async () => {
    const r = await checkAdLimits(base({ readVolume: async () => { throw new MetaError("x", 17, "rate_limit", "x", undefined, undefined, "User request limit reached"); } }));
    expect(r.blocks).toEqual([]);
    expect(r.warnings).toEqual(["Conta Conta 1: não foi possível verificar o limite de anúncios (O Facebook pediu uma pausa (limite de chamadas). Tente de novo em alguns minutos; nada foi perdido.)"]);
  });
  it("no token (reason as text) also only warns, and the other accounts are still checked", async () => {
    const r = await checkAdLimits(base({
      accounts: [{ id: "c1", name: "Conta 1" }, { id: "c2", name: "Conta 2" }],
      readVolume: async (id) => (id === "c1" ? "A conta não tem conexão." : [row("111", 240, 250)]),
    }));
    expect(r.warnings).toEqual(["Conta Conta 1: não foi possível verificar o limite de anúncios (A conta não tem conexão.)"]);
    expect(r.blocks).toHaveLength(1);
  });
  it("error counting the queue: warns and checks only with Meta and the new ones", async () => {
    const r = await checkAdLimits(base({ countPending: async () => { throw new Error("db"); } }));
    expect(r.warnings[0]).toMatch(/Não foi possível contar os anúncios já na fila/);
    expect(r.blocks).toEqual(["Página Loja X: 240 em veiculação/análise + 0 na fila + 50 novos excede o limite de 250."]);
  });
  it("a page Meta did not list has no known limit: passes", async () => {
    expect(await checkAdLimits(base({ readVolume: async () => [row("999", 250, 250)] }))).toEqual({ blocks: [], warnings: [] });
  });
  it("ads created paused do not count toward the Meta limit: above the limit it only warns", async () => {
    expect(await checkAdLimits(base({ activate: false }))).toEqual({
      blocks: [], warnings: ["Página Loja X: 240 em veiculação/análise + 30 na fila + 50 novos = 320 de 250. Os anúncios serão criados pausados e só contam no limite ao ativar."],
    });
  });
  it("Meta taking longer than the timeout does not hold publishing: the remaining accounts become notices", async () => {
    let calls = 0;
    const r = await checkAdLimits(base({
      accounts: [{ id: "c1", name: "Conta 1" }, { id: "c2", name: "Conta 2" }],
      timeoutMs: 20,
      readVolume: () => { calls++; return new Promise(() => {}); },
    }));
    expect(r).toEqual({ blocks: [], warnings: [
      "Conta Conta 1: não foi possível verificar o limite de anúncios (tempo esgotado)",
      "Conta Conta 2: não foi possível verificar o limite de anúncios (tempo esgotado)",
    ] });
    expect(calls).toBe(1);
  });
  it("without ads in the plan it does not call Meta", async () => {
    let calls = 0;
    expect(await checkAdLimits(base({ newAds: new Map(), readVolume: async () => { calls++; return []; } }))).toEqual({ blocks: [], warnings: [] });
    expect(calls).toBe(0);
  });
});
