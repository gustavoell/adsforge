import { describe, expect, it } from "vitest";
import { expand, fxRate } from "@/lib/bulk/expand";
import { dailyFxRates } from "@/lib/bulk/fx";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";

// member Settings Default Currency and Timezone applied on submit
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
  now: new Date("2026-12-01T02:00:00Z"), // 23:00 on 11/30 in São Paulo, 18:00 in Los Angeles, 11:00 on 12/01 in Tokyo
};
const itemOf = (r: ReturnType<typeof expand>, level: string, acc: string) => r.items.find((i) => i.level === level && i.adAccountId === acc)!;

describe("expand: member Default Currency", () => {
  it("converts budget, limits and bid to each account currency, rounding to the cent", () => {
    const r = expand({ ...base, fx: { from: "BRL", rates: { USD: 0.17997 } } }, ctx);
    expect(itemOf(r, "campaign", "act_1").payload).toMatchObject({ daily_budget: 5000 }); // same currency: no conversion
    expect(itemOf(r, "campaign", "act_2").payload).toMatchObject({ daily_budget: 900 }); // 50 × 0.17997 = 8.9985 → US$ 9.00
    expect(itemOf(r, "adset", "act_2").payload).toMatchObject({ daily_min_spend_target: 180, daily_spend_cap: 360, bid_amount: 60 });
    expect(itemOf(r, "adset", "act_1").payload).toMatchObject({ bid_amount: 333 });
  });
  it("without fx nothing changes; a missing rate for the account currency rejects", () => {
    expect(itemOf(expand(base, ctx), "campaign", "act_2").payload).toMatchObject({ daily_budget: 5000 });
    expect(fxRate(undefined, "USD")).toBe(1);
    expect(() => expand({ ...base, fx: { from: "EUR", rates: { USD: 1.1 } } }, ctx)).toThrow(/câmbio de EUR para BRL/);
  });
  it("schema: fx only with a known currency and a positive rate; an invalid timezone rejects", () => {
    expect(bulkConfigSchema.safeParse({ ...base, fx: { from: "GBP", rates: {} } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, fx: { from: "BRL", rates: { USD: 0 } } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, fusoMembro: "Lua/Base" }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, fx: { from: "BRL", rates: { USD: 0.18 } }, fusoMembro: "Asia/Tokyo" }).success).toBe(true);
  });
});

describe("expand: member Timezone", () => {
  it("the name date uses the member timezone; without it, the account timezone", () => {
    expect(itemOf(expand(base, ctx), "campaign", "act_1").name).toMatch(/^30\/11/);
    expect(itemOf(expand({ ...base, fusoMembro: "Asia/Tokyo" }, ctx), "campaign", "act_2").name).toMatch(/^01\/12/);
  });
  it("schedule 'single' mode reads the time in the member timezone", () => {
    const sch = { start: "2026-12-10T08:00", tz: "single" as const };
    expect(itemOf(expand({ ...base, schedule: sch }, ctx), "adset", "act_2").payload.start_time).toBe("2026-12-10T08:00:00-03:00");
    expect(itemOf(expand({ ...base, schedule: sch, fusoMembro: "Asia/Tokyo" }, ctx), "adset", "act_2").payload.start_time).toBe("2026-12-10T08:00:00+09:00");
  });
});

describe("dailyFxRates", () => {
  const resp = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
  it("reads the requested rates and does not fetch when every account is already in the member currency", async () => {
    expect(await dailyFxRates("BRL", ["USD", "BRL", "USD"], resp({ rates: { USD: 0.18 } }))).toEqual({ USD: 0.18 });
    expect(await dailyFxRates("BRL", ["BRL"], (() => { throw new Error("não devia buscar"); }) as typeof fetch)).toEqual({});
  });
  it("network failure, bad response, missing rate or odd code returns null", async () => {
    expect(await dailyFxRates("BRL", ["USD"], (async () => { throw new Error("rede"); }) as typeof fetch)).toBeNull();
    expect(await dailyFxRates("BRL", ["USD"], resp({}, false))).toBeNull();
    expect(await dailyFxRates("BRL", ["USD", "EUR"], resp({ rates: { USD: 0.18 } }))).toBeNull();
    expect(await dailyFxRates("BRL", ["US D"], resp({ rates: {} }))).toBeNull();
  });
});
