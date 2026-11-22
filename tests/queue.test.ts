import { describe, expect, it } from "vitest";
import { RETRY_RESET, hasActiveJob, isStuckPublishing } from "@/lib/bulk/queue";
import { approvalRate, budgetUpdate, copyBlock, effectiveFilter, typeMatches, periodPreset, resultsOf, reviewReasons } from "@/lib/meta/manage";

describe("fila", () => {
  it("retry zera tentativas mas não toca needs_check nem fb_id", () => {
    expect(RETRY_RESET).toEqual({ status: "pending", attempts: 0, next_attempt_at: null, error: null });
    expect(Object.keys(RETRY_RESET)).not.toContain("needs_check");
    expect(Object.keys(RETRY_RESET)).not.toContain("fb_id");
  });
  it("publishing travado: mais de 5 min (ou sem carimbo)", () => {
    const now = Date.parse("2026-01-01T12:00:00Z");
    expect(isStuckPublishing("publishing", "2026-01-01T11:54:00Z", now)).toBe(true);
    expect(isStuckPublishing("publishing", "2026-01-01T11:57:00Z", now)).toBe(false);
    expect(isStuckPublishing("publishing", null, now)).toBe(true);
    expect(isStuckPublishing("queued", "2026-01-01T11:00:00Z", now)).toBe(false);
  });
  it("polling só com lote ativo", () => {
    expect(hasActiveJob([{ status: "done" }, { status: "failed" }])).toBe(false);
    expect(hasActiveJob([{ status: "done" }, { status: "running" }])).toBe(true);
  });
});

describe("campanhas", () => {
  it("período -> date_preset (desconhecido cai em 7 dias)", () => {
    expect(["hoje", "ontem", "7d", "14d", "30d", "mes"].map(periodPreset)).toEqual(["today", "yesterday", "last_7d", "last_14d", "last_30d", "this_month"]);
    expect(periodPreset("x")).toBe("last_7d");
  });
  it("resultado pelo objetivo", () => {
    const a = [{ action_type: "link_click", value: "40" }, { action_type: "purchase", value: "3" }];
    expect(resultsOf("OUTCOME_TRAFFIC", a)).toBe(40);
    expect(resultsOf("OUTCOME_SALES", a)).toBe(3);
    expect(resultsOf("OUTCOME_LEADS", a)).toBe(0);
    expect(resultsOf("OUTCOME_AWARENESS", a)).toBeNull();
    expect(resultsOf(undefined, undefined)).toBeNull();
  });
  it("orçamento: converte e recusa o outro tipo", () => {
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", 75.5, "BRL")).toEqual({ ok: true, field: "daily_budget", minor: 7550 });
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", 500, "JPY")).toMatchObject({ minor: 500 });
    expect(budgetUpdate({ lifetime_budget: "90000" }, "daily", 10, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({ daily_budget: "5000" }, "lifetime", 10, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({}, "daily", 10, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", -1, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", NaN, "BRL")).toMatchObject({ ok: false });
  });
  it("motivos de reprovação e taxa de aprovação", () => {
    expect(reviewReasons({ global: { "Texto proibido": "Remova promessas." } })).toEqual(["Texto proibido: Remova promessas."]);
    expect(reviewReasons(undefined)).toEqual([]);
    expect(approvalRate(["ACTIVE", "DISAPPROVED", "PAUSED", "ACTIVE"])).toBe(75);
    expect(approvalRate([])).toBeNull();
  });
  it("moeda desconhecida recusa orçamento", () => {
    const r = budgetUpdate({ daily_budget: "5000" }, "daily", 10, null);
    expect(r).toMatchObject({ ok: false });
  });
  it("filtro de effective_status por nível", () => {
    expect(effectiveFilter("campaign")).not.toContain("CAMPAIGN_PAUSED");
    expect(effectiveFilter("adset")).toContain("CAMPAIGN_PAUSED");
    expect(effectiveFilter("adset")).not.toContain("ADSET_PAUSED");
    expect(effectiveFilter("ad")).toEqual(expect.arrayContaining(["ADSET_PAUSED", "DISAPPROVED", "PENDING_REVIEW", "PREAPPROVED", "PENDING_BILLING_INFO"]));
  });
  it("duplicar: recusa com mais de 3 filhos", () => {
    expect(copyBlock(3)).toBeNull();
    expect(copyBlock(4)).toContain("Gerenciador da Meta");
  });
  it("tipo do objeto precisa bater com o nível", () => {
    for (const [l, t] of [["campaign", "campaign"], ["campaign", "Campaign"], ["adset", "adset"], ["adset", "AdSet"], ["adset", "ad_set"], ["ad", "Ad"]] as const) expect(typeMatches(l, t)).toBe(true);
    expect(typeMatches("adset", "ad")).toBe(false);
    expect(typeMatches("campaign", "AdSet")).toBe(false);
    expect(typeMatches("adset", undefined)).toBe(false);
  });
});
