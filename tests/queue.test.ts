import { describe, expect, it } from "vitest";
import { RETRY_RESET, canTrash, ERROR_KIND_LABEL, errorKindOf, hasActiveJob, isStuckPublishing, jobActionAllowed, leftActive, normalizeKind } from "@/lib/bulk/queue";
import { approvalRate, budgetUpdate, copyBlock, effectiveFilter, levelMatches, periodPreset, resultsOf, reviewReasons } from "@/lib/meta/manage";

describe("queue", () => {
  it("retry resets attempts but does not touch needs_check or fb_id", () => {
    expect(RETRY_RESET).toEqual({ status: "pending", attempts: 0, next_attempt_at: null, error: null, error_kind: null });
    expect(Object.keys(RETRY_RESET)).not.toContain("needs_check");
    expect(Object.keys(RETRY_RESET)).not.toContain("fb_id");
  });
  it("stuck publishing: more than 5 min (or no timestamp)", () => {
    const now = Date.parse("2026-01-01T12:00:00Z");
    expect(isStuckPublishing("publishing", "2026-01-01T11:54:00Z", now)).toBe(true);
    expect(isStuckPublishing("publishing", "2026-01-01T11:57:00Z", now)).toBe(false);
    expect(isStuckPublishing("publishing", null, now)).toBe(true);
    expect(isStuckPublishing("queued", "2026-01-01T11:00:00Z", now)).toBe(false);
  });
  it("trash only for a stopped job", () => {
    for (const s of ["draft", "done", "partial", "failed", "canceled"]) expect(canTrash(s)).toBe(true);
    for (const s of ["queued", "running", "publishing"]) expect(canTrash(s)).toBe(false);
  });
  it("trashed job rejects everything except restore", () => {
    expect(jobActionAllowed(null)).toBe(true);
    expect(jobActionAllowed("2026-01-01T00:00:00Z")).toBe(false);
    expect(jobActionAllowed("2026-01-01T00:00:00Z", true)).toBe(true);
  });
  it("error class from Meta's kind", () => {
    expect(["auth", "permission", "rate_limit", "invalid", "temporary", "unknown", undefined].map((k) => errorKindOf(k)))
      .toEqual(["conexao", "permissao", "limite", "outro", "temporario", "outro", "outro"]);
    // code/subcode refine the class as in the reference classifier (190 with 459/464 is Token Expired there)
    expect([errorKindOf("auth", 190, 459), errorKindOf("auth", 190, 464), errorKindOf("auth", 190, 463), errorKindOf("invalid", 100, 1885183), errorKindOf("unknown", 368)])
      .toEqual(["conexao", "conexao", "conexao", "app_dev", "politica"]);
    // every stored class has a label; the "invalido" of old items becomes Unknown
    for (const k of ["auth", "permission", "rate_limit", "invalid", "temporary", undefined]) expect(ERROR_KIND_LABEL[errorKindOf(k)]).toBeDefined();
    expect([normalizeKind("invalido"), normalizeKind("limite"), normalizeKind(null)]).toEqual(["outro", "limite", null]);
  });
  it("polling only with an active job", () => {
    expect(hasActiveJob([{ status: "done" }, { status: "failed" }])).toBe(false);
    expect(hasActiveJob([{ status: "done" }, { status: "running" }])).toBe(true);
  });
  it("jobs that left the queue/processing between two reads", () => {
    const before = [{ id: "a", status: "running" }, { id: "b", status: "queued" }, { id: "c", status: "done" }, { id: "d", status: "publishing" }];
    const after = [{ id: "a", status: "partial" }, { id: "b", status: "running" }, { id: "c", status: "done" }, { id: "d", status: "canceled" }, { id: "e", status: "done" }];
    expect(leftActive(before, after)).toEqual(["a", "d"]); // a job that was already finished when it arrived (c, e) does not count
    expect(leftActive([], after)).toEqual([]);
  });
});

describe("campaigns", () => {
  it("period -> date_preset (unknown falls back to 7 days)", () => {
    expect(["hoje", "ontem", "7d", "14d", "30d", "mes"].map(periodPreset)).toEqual(["today", "yesterday", "last_7d", "last_14d", "last_30d", "this_month"]);
    expect(periodPreset("x")).toBe("last_7d");
  });
  it("result by objective", () => {
    const a = [{ action_type: "link_click", value: "40" }, { action_type: "purchase", value: "3" }];
    expect(resultsOf("OUTCOME_TRAFFIC", a)).toBe(40);
    expect(resultsOf("OUTCOME_SALES", a)).toBe(3);
    expect(resultsOf("OUTCOME_LEADS", a)).toBe(0);
    expect(resultsOf("OUTCOME_AWARENESS", a)).toBeNull();
    expect(resultsOf(undefined, undefined)).toBeNull();
  });
  it("budget: converts and rejects the other type", () => {
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", 75.5, "BRL")).toEqual({ ok: true, field: "daily_budget", minor: 7550 });
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", 500, "JPY")).toMatchObject({ minor: 500 });
    expect(budgetUpdate({ lifetime_budget: "90000" }, "daily", 10, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({ daily_budget: "5000" }, "lifetime", 10, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({}, "daily", 10, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", -1, "BRL")).toMatchObject({ ok: false });
    expect(budgetUpdate({ daily_budget: "5000" }, "daily", NaN, "BRL")).toMatchObject({ ok: false });
  });
  it("rejection reasons and approval rate", () => {
    expect(reviewReasons({ global: { "Texto proibido": "Remova promessas." } })).toEqual(["Texto proibido: Remova promessas."]);
    expect(reviewReasons(undefined)).toEqual([]);
    expect(approvalRate(["ACTIVE", "DISAPPROVED", "PAUSED", "ACTIVE"])).toBe(75);
    expect(approvalRate([])).toBeNull();
  });
  it("unknown currency rejects the budget", () => {
    const r = budgetUpdate({ daily_budget: "5000" }, "daily", 10, null);
    expect(r).toMatchObject({ ok: false });
  });
  it("effective_status filter by level", () => {
    expect(effectiveFilter("campaign")).not.toContain("CAMPAIGN_PAUSED");
    expect(effectiveFilter("adset")).toContain("CAMPAIGN_PAUSED");
    expect(effectiveFilter("adset")).not.toContain("ADSET_PAUSED");
    expect(effectiveFilter("ad")).toEqual(expect.arrayContaining(["ADSET_PAUSED", "DISAPPROVED", "PENDING_REVIEW", "PREAPPROVED", "PENDING_BILLING_INFO"]));
  });
  it("copy: rejects with more than 3 children", () => {
    expect(copyBlock(3)).toBeNull();
    expect(copyBlock(4)).toContain("Gerenciador da Meta");
  });
  it("copy fails closed without a numeric count", () => {
    expect(copyBlock(1, 2)).toBeNull();
    expect(copyBlock(undefined, 1)).toContain("Gerenciador");
    expect(copyBlock(1, "2")).toContain("Gerenciador");
    expect(copyBlock(1, NaN)).toContain("Gerenciador");
  });
  it("level is checked by the node's own field", () => {
    expect(levelMatches("campaign", { objective: "OUTCOME_SALES" })).toBe(true);
    expect(levelMatches("campaign", { objective: "" })).toBe(false);
    expect(levelMatches("campaign", {})).toBe(false);
    expect(levelMatches("adset", { optimization_goal: "LINK_CLICKS" })).toBe(true);
    expect(levelMatches("adset", { campaign_id: "123" })).toBe(false); // an ad does not pass as an ad set;
    expect(levelMatches("adset", {})).toBe(false);
    expect(levelMatches("ad", { adset_id: "9" })).toBe(true);
    expect(levelMatches("ad", { campaign_id: "1" })).toBe(false);
  });
});
