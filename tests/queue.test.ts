import { describe, expect, it } from "vitest";
import { RETRY_RESET, canTrash, ERROR_KIND_LABEL, errorKindOf, hasActiveJob, isStuckPublishing, jobActionAllowed, leftActive, normalizeKind } from "@/lib/bulk/queue";
import { approvalRate, budgetUpdate, copyBlock, effectiveFilter, levelMatches, periodPreset, resultsOf, reviewReasons } from "@/lib/meta/manage";

describe("fila", () => {
  it("retry zera tentativas mas não toca needs_check nem fb_id", () => {
    expect(RETRY_RESET).toEqual({ status: "pending", attempts: 0, next_attempt_at: null, error: null, error_kind: null });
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
  it("lixeira só para lote parado", () => {
    for (const s of ["draft", "done", "partial", "failed", "canceled"]) expect(canTrash(s)).toBe(true);
    for (const s of ["queued", "running", "publishing"]) expect(canTrash(s)).toBe(false);
  });
  it("lote na lixeira recusa tudo menos restaurar", () => {
    expect(jobActionAllowed(null)).toBe(true);
    expect(jobActionAllowed("2026-01-01T00:00:00Z")).toBe(false);
    expect(jobActionAllowed("2026-01-01T00:00:00Z", true)).toBe(true);
  });
  it("classe de erro a partir do kind da Meta", () => {
    expect(["auth", "permission", "rate_limit", "invalid", "temporary", "unknown", undefined].map((k) => errorKindOf(k)))
      .toEqual(["conexao", "permissao", "limite", "outro", "temporario", "outro", "outro"]);
    // code/subcode refinam a classe como no classificador da referência (190 com 459/464 é Token Expired lá)
    expect([errorKindOf("auth", 190, 459), errorKindOf("auth", 190, 464), errorKindOf("auth", 190, 463), errorKindOf("invalid", 100, 1885183), errorKindOf("unknown", 368)])
      .toEqual(["conexao", "conexao", "conexao", "app_dev", "politica"]);
    // toda classe gravada tem rótulo; o "invalido" dos itens antigos vira Unknown
    for (const k of ["auth", "permission", "rate_limit", "invalid", "temporary", undefined]) expect(ERROR_KIND_LABEL[errorKindOf(k)]).toBeDefined();
    expect([normalizeKind("invalido"), normalizeKind("limite"), normalizeKind(null)]).toEqual(["outro", "limite", null]);
  });
  it("polling só com lote ativo", () => {
    expect(hasActiveJob([{ status: "done" }, { status: "failed" }])).toBe(false);
    expect(hasActiveJob([{ status: "done" }, { status: "running" }])).toBe(true);
  });
  it("lotes que saíram da fila/processamento entre duas leituras", () => {
    const antes = [{ id: "a", status: "running" }, { id: "b", status: "queued" }, { id: "c", status: "done" }, { id: "d", status: "publishing" }];
    const depois = [{ id: "a", status: "partial" }, { id: "b", status: "running" }, { id: "c", status: "done" }, { id: "d", status: "canceled" }, { id: "e", status: "done" }];
    expect(leftActive(antes, depois)).toEqual(["a", "d"]); // lote que já chegou terminado (c, e) não conta
    expect(leftActive([], depois)).toEqual([]);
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
  it("duplicar falha fechada sem contagem numérica", () => {
    expect(copyBlock(1, 2)).toBeNull();
    expect(copyBlock(undefined, 1)).toContain("Gerenciador");
    expect(copyBlock(1, "2")).toContain("Gerenciador");
    expect(copyBlock(1, NaN)).toContain("Gerenciador");
  });
  it("nível confere pelo campo próprio do nó", () => {
    expect(levelMatches("campaign", { objective: "OUTCOME_SALES" })).toBe(true);
    expect(levelMatches("campaign", { objective: "" })).toBe(false);
    expect(levelMatches("campaign", {})).toBe(false);
    expect(levelMatches("adset", { optimization_goal: "LINK_CLICKS" })).toBe(true);
    expect(levelMatches("adset", { campaign_id: "123" })).toBe(false); // anúncio não passa por conjunto;
    expect(levelMatches("adset", {})).toBe(false);
    expect(levelMatches("ad", { adset_id: "9" })).toBe(true);
    expect(levelMatches("ad", { campaign_id: "1" })).toBe(false);
  });
});
