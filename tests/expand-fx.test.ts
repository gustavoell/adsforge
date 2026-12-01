import { describe, expect, it } from "vitest";
import { expand, taxaFx } from "@/lib/bulk/expand";
import { cambioDoDia } from "@/lib/bulk/fx";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";

// Moeda Padrão e Fuso das Configurações do membro aplicados no envio
const base: BulkConfig = {
  accounts: [{ adAccountId: "act_1", pageId: "p1", pixelId: "px" }, { adAccountId: "act_2", pageId: "p1", pixelId: "px" }],
  objective: "OUTCOME_SALES",
  budget: { mode: "CBO", amount: 50, type: "daily", adsetSpendMin: 10, adsetSpendMax: 20 },
  bidStrategy: "COST_CAP", bidAmount: 3.33,
  creativeLevel: "AD", creatives: ["a"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "{data} {conta}", adset: "S", ad: "A" },
  activateOnPublish: false,
};
const ctx = {
  accountNames: { act_1: "BR", act_2: "US" },
  accountCurrencies: { act_1: "BRL", act_2: "USD" },
  accountTimezones: { act_1: "America/Sao_Paulo", act_2: "America/Los_Angeles" },
  creativeNames: { a: "va" },
  now: new Date("2026-12-01T02:00:00Z"), // 23h de 30/11 em São Paulo, 18h em Los Angeles, 11h de 01/12 em Tóquio
};
const de = (r: ReturnType<typeof expand>, level: string, acc: string) => r.items.find((i) => i.level === level && i.adAccountId === acc)!;

describe("expand: Moeda Padrão do membro", () => {
  it("converte orçamento, limites e lance para a moeda de cada conta, arredondando ao centavo", () => {
    const r = expand({ ...base, fx: { from: "BRL", rates: { USD: 0.17997 } } }, ctx);
    expect(de(r, "campaign", "act_1").payload).toMatchObject({ daily_budget: 5000 }); // mesma moeda: sem conversão
    expect(de(r, "campaign", "act_2").payload).toMatchObject({ daily_budget: 900 }); // 50 × 0,17997 = 8,9985 → US$ 9,00
    expect(de(r, "adset", "act_2").payload).toMatchObject({ daily_min_spend_target: 180, daily_spend_cap: 360, bid_amount: 60 });
    expect(de(r, "adset", "act_1").payload).toMatchObject({ bid_amount: 333 });
  });
  it("sem fx nada muda; taxa ausente para a moeda da conta recusa", () => {
    expect(de(expand(base, ctx), "campaign", "act_2").payload).toMatchObject({ daily_budget: 5000 });
    expect(taxaFx(undefined, "USD")).toBe(1);
    expect(() => expand({ ...base, fx: { from: "EUR", rates: { USD: 1.1 } } }, ctx)).toThrow(/câmbio de EUR para BRL/);
  });
  it("schema: fx só com moeda conhecida e taxa positiva; fuso inválido recusa", () => {
    expect(bulkConfigSchema.safeParse({ ...base, fx: { from: "GBP", rates: {} } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, fx: { from: "BRL", rates: { USD: 0 } } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, fusoMembro: "Lua/Base" }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, fx: { from: "BRL", rates: { USD: 0.18 } }, fusoMembro: "Asia/Tokyo" }).success).toBe(true);
  });
});

describe("expand: Fuso do membro", () => {
  it("a data do nome sai no fuso do membro; sem ele, no fuso da conta", () => {
    expect(de(expand(base, ctx), "campaign", "act_1").name).toMatch(/^30\/11/);
    expect(de(expand({ ...base, fusoMembro: "Asia/Tokyo" }, ctx), "campaign", "act_2").name).toMatch(/^01\/12/);
  });
  it("modo 'single' do agendamento lê a hora no fuso do membro", () => {
    const sch = { start: "2026-12-10T08:00", tz: "single" as const };
    expect(de(expand({ ...base, schedule: sch }, ctx), "adset", "act_2").payload.start_time).toBe("2026-12-10T08:00:00-03:00");
    expect(de(expand({ ...base, schedule: sch, fusoMembro: "Asia/Tokyo" }, ctx), "adset", "act_2").payload.start_time).toBe("2026-12-10T08:00:00+09:00");
  });
});

describe("cambioDoDia", () => {
  const resp = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
  it("lê as taxas pedidas e não busca quando todas as contas já estão na moeda do membro", async () => {
    expect(await cambioDoDia("BRL", ["USD", "BRL", "USD"], resp({ rates: { USD: 0.18 } }))).toEqual({ USD: 0.18 });
    expect(await cambioDoDia("BRL", ["BRL"], (() => { throw new Error("não devia buscar"); }) as typeof fetch)).toEqual({});
  });
  it("falha de rede, resposta ruim, taxa faltando ou código estranho devolve null", async () => {
    expect(await cambioDoDia("BRL", ["USD"], (async () => { throw new Error("rede"); }) as typeof fetch)).toBeNull();
    expect(await cambioDoDia("BRL", ["USD"], resp({}, false))).toBeNull();
    expect(await cambioDoDia("BRL", ["USD", "EUR"], resp({ rates: { USD: 0.18 } }))).toBeNull();
    expect(await cambioDoDia("BRL", ["US D"], resp({ rates: {} }))).toBeNull();
  });
});
