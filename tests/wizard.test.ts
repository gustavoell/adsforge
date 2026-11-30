import { describe, expect, it } from "vitest";
import type { BulkConfig } from "@/lib/bulk/schema";
import { bulkConfigSchema } from "@/lib/bulk/schema";
import { bidOptions, coerceBid, createLabel, currencySymbol, fmtBytes, mediaLine, paginate, progressPct, relativo, savedAgo, stepIssue, stepIssues, structureSummary } from "@/lib/bulk/wizard";

describe("wizard helpers", () => {
  it("progresso por passo", () => expect([0, 1, 2, 3].map(progressPct)).toEqual([25, 50, 75, 100]));
  it("lances por objetivo", () => {
    expect(bidOptions("OUTCOME_AWARENESS")).toEqual(["LOWEST_COST_WITHOUT_CAP"]);
    expect(bidOptions("OUTCOME_LEADS")).not.toContain("LOWEST_COST_WITH_MIN_ROAS");
    expect(bidOptions("OUTCOME_SALES")).toHaveLength(4);
    expect(coerceBid("OUTCOME_AWARENESS", "COST_CAP")).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(coerceBid("OUTCOME_SALES", "COST_CAP")).toBe("COST_CAP");
  });
  it("validade dos passos", () => {
    expect(stepIssue(0, {})).toMatch(/criativo/);
    expect(stepIssue(0, { creatives: ["a"] })).toBeNull();
    const base: Partial<BulkConfig> = { accounts: [{ adAccountId: "a", pageId: "p" }], budget: { mode: "CBO", amount: 10, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP", creativeLevel: "AD", campaignCount: 1, adSetsPerCampaign: 1, adsPerCreative: 1 };
    expect(stepIssue(1, base)).toBeNull();
    expect(stepIssue(1, { ...base, bidStrategy: "COST_CAP" })).toMatch(/lance/);
    expect(stepIssue(1, { ...base, budget: { mode: "CBO", type: "daily", amount: 0 } })).toBeNull(); // orçamento agora é validado no passo 3
    expect(stepIssue(2, { ...base, objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", type: "daily", amount: 0 } })).toMatch(/Orçamento/);
    expect(stepIssue(2, { ...base, objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", type: "daily", amount: 0 }, existingCampaign: { id: "1", name: "x", budgetMode: "CBO" } })).toBeNull();
    expect(stepIssue(2, { ...base, objective: "OUTCOME_SALES" })).toMatch(/pixel/);
    expect(stepIssue(2, { ...base, objective: "OUTCOME_TRAFFIC", targeting: { geo_locations: { countries: ["BR"] }, publisher_platforms: [] } })).toMatch(/Posicionamentos inválidos/);
    expect(stepIssue(2, { ...base, objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 1, type: "lifetime" } })).toMatch(/término/);
    expect(stepIssue(3, { ...base, texts: { primaryTexts: [], headlines: [], descriptions: [], url: "x", cta: "A" } })).toMatch(/URL/);
    expect(stepIssue(3, { ...base, texts: { primaryTexts: [], headlines: [], descriptions: [], url: "https://a.com", cta: "A" } })).toBeNull();
    const txt = (url: string) => ({ ...base, texts: { primaryTexts: [], headlines: [], descriptions: [], url, cta: "A" } });
    expect(stepIssue(3, txt(""))).toBe("URL de Destino obrigatória");
    expect(stepIssue(3, txt("https://ttps://a.com"))).toMatch(/inválida/);
    expect(stepIssue(3, txt("https://site"))).toMatch(/inválida/);
    // sem esquema vale, como na referência (o schema completa com https://)
    for (const ok of ["www.site.com", "site.com/x?y=1"]) expect(stepIssue(3, txt(ok))).toBeNull();
    for (const ruim of ["abc", "http://a b", "ftp://a.com"]) expect(stepIssue(3, txt(ruim))).toMatch(/inválida/);
    expect(stepIssues(3, { ...txt(""), accounts: [{ adAccountId: "a", pageId: "" }] })).toEqual(["URL de Destino obrigatória", "Selecione uma página do Facebook"]);
    // agendamento: mínimo de 24 h e início no passado
    const ag = (start: string | undefined, end: string) => ({ ...base, objective: "OUTCOME_TRAFFIC" as const, schedule: { tz: "account" as const, start, end } });
    expect(stepIssue(2, ag("2026-01-01T10:00", "2026-01-02T09:59"))).toBe("Agendamento inválido (mínimo 24 horas)");
    expect(stepIssue(2, ag("2026-01-01T10:00", "2026-01-02T10:00"))).toBeNull();
    expect(stepIssue(2, ag(undefined, "2026-01-02T10:00"), false, ["2026-01-01T12:00"])).toBe("Agendamento inválido (mínimo 24 horas)");
    expect(stepIssue(2, ag("2026-01-01T10:00", "2026-01-05T10:00"), false, ["2026-01-01T11:00"])).toMatch(/já passou/);
    expect(stepIssue(1, { ...base, bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", performanceGoal: "VALUE", roasGoal: 1500 })).toBe("Defina o valor da estratégia de lance");
    // limites de gasto: mínimo >= máximo trava o passo 3 só em CBO (em ABO nem vão para a Meta)
    const lim = (mode: "CBO" | "ABO", adsetSpendMin: number, adsetSpendMax: number, extra: Partial<BulkConfig> = {}) => stepIssues(2, { ...base, objective: "OUTCOME_TRAFFIC", budget: { mode, amount: 50, type: "daily", adsetSpendMin, adsetSpendMax }, ...extra });
    expect(lim("CBO", 40, 30)).toEqual(["O mínimo precisa ser menor que o máximo."]);
    expect(lim("CBO", 30, 30)).toEqual(["O mínimo precisa ser menor que o máximo."]);
    expect(lim("CBO", 20, 30)).toEqual([]);
    expect(lim("ABO", 40, 30)).toEqual([]);
    expect(lim("ABO", 40, 30, { existingCampaign: { id: "123456", name: "x", budgetMode: "CBO" } })).toEqual(["O mínimo precisa ser menor que o máximo."]);
  });
  it("mídia e moeda", () => {
    expect(mediaLine({ kind: "image", width: 1254, height: 1254, sizeBytes: 3_430_000 })).toBe("Imagem · 1254×1254 · 3,43 MB");
    expect(mediaLine({ kind: "video", width: null, height: null, sizeBytes: null })).toBe("Vídeo");
    expect(fmtBytes(820_000)).toBe("820 KB");
    expect(currencySymbol("BRL")).toBe("R$");
    expect(currencySymbol(null)).toBe("$");
  });
  it("resumo da estrutura", () => {
    const c: Partial<BulkConfig> = { accounts: [{ adAccountId: "a", pageId: "p" }, { adAccountId: "b", pageId: "p" }], creatives: ["m1", "m2"], creativeLevel: "AD", campaignCount: 3, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1 };
    const s = structureSummary(c)!;
    expect(s).toMatchObject({ campaigns: 6, adsets: 6, ads: 12 });
    expect(s.line).toBe("2 contas × 3 campanhas por conta = 6 campanhas · 6 conjuntos · 12 anúncios");
    expect(structureSummary({ ...c, campaignCount: 0 })).toBeNull();
    expect(createLabel(1)).toBe("Criar Campanha");
    expect(createLabel(6)).toBe("Criar 6 Campanhas");
  });
  it("salvo há e paginação", () => {
    expect([relativo(0, 7 * 3_600_000), relativo(0, 0)]).toEqual(["há 7 horas", "agora"]);
    expect(savedAgo(null, 5)).toBeNull();
    expect(savedAgo(0, 3000)).toBe("salvo agora");
    expect(savedAgo(0, 125_000)).toBe("salvo há 2 min");
    const p = paginate([...Array(45).keys()], 9, 20);
    expect(p).toMatchObject({ pages: 3, page: 2 });
    expect(p.rows).toHaveLength(5);
  });
  it("schema recusa lance incompatível com o objetivo", () => {
    const ok = { accounts: [{ adAccountId: "a", pageId: "p", pixelId: "x" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 10, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP", creativeLevel: "AD", creatives: ["m"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1, texts: { primaryTexts: [], headlines: [], descriptions: [], url: "https://a.com", cta: "LEARN_MORE" }, targeting: {}, naming: { campaign: "c", adset: "s", ad: "a" }, activateOnPublish: false };
    expect(bulkConfigSchema.safeParse(ok).success).toBe(true);
    const aw = bulkConfigSchema.safeParse({ ...ok, objective: "OUTCOME_AWARENESS", bidStrategy: "COST_CAP", bidAmount: 5 });
    expect(aw.success).toBe(false);
    expect(aw.error?.issues[0].message).toMatch(/Reconhecimento/);
    expect(bulkConfigSchema.safeParse({ ...ok, objective: "OUTCOME_AWARENESS" }).success).toBe(true);
    const leads = bulkConfigSchema.safeParse({ ...ok, objective: "OUTCOME_LEADS", bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2 });
    expect(leads.error?.issues[0].message).toMatch(/Cadastros/);
  });
});
