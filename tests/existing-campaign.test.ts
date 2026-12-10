import { describe, expect, it } from "vitest";
import { expand } from "@/lib/bulk/expand";
import { verifyExistingCampaign } from "@/lib/bulk/existing";
import { buildItemRows } from "@/lib/bulk/plan";
import { runPublish, type PublishStore } from "@/lib/bulk/publish";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import { liveSummary } from "@/lib/bulk/wizard";

const acc = (id: string) => ({ adAccountId: id, pageId: "p1", pixelId: "px" });
const base = {
  accounts: [acc("act_1")], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: ["a", "b"], campaignCount: 3, campaignsPerCreative: 3, adSetsPerCampaign: 2, adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C{n}", adset: "S{conjunto_n}", ad: "A{anuncio_n}" }, activateOnPublish: false,
} as BulkConfig;
const ctx = { accountNames: { act_1: "L1" }, accountCurrencies: { act_1: "BRL" }, accountTimezones: {}, creativeNames: {}, now: new Date("2026-11-22T12:00:00Z") };
const ex = (budgetMode: "CBO" | "ABO") => ({ id: "120000000001", name: "Minha campanha {n}", budgetMode });
const run = (o: Partial<BulkConfig>) => expand({ ...base, ...o }, ctx);

describe("existing campaign", () => {
  it("schema: rejects more than one account and CAMPAIGN level", () => {
    const parse = (o: object) => bulkConfigSchema.safeParse({ ...base, ...o });
    expect(parse({ existingCampaign: ex("ABO") }).success).toBe(true);
    expect(parse({ existingCampaign: ex("ABO"), accounts: [acc("act_1"), acc("act_2")] }).success).toBe(false);
    expect(parse({ existingCampaign: ex("ABO"), creativeLevel: "CAMPAIGN" }).success).toBe(false);
    expect(parse({ existingCampaign: { ...ex("ABO"), id: "abc" } }).success).toBe(false);
  });
  it("expand CBO: 1 campaign with fbId, no budget POST, ad sets without budget", () => {
    const r = run({ existingCampaign: ex("CBO") });
    const [camp, ...rest] = r.items;
    expect(r.totals.campaigns).toBe(1);
    expect(camp).toMatchObject({ level: "campaign", fbId: "120000000001", name: "Minha campanha {n}" });
    expect(camp.payload).not.toHaveProperty("daily_budget");
    expect(camp.payload).not.toHaveProperty("status");
    for (const s of rest.filter((i) => i.level === "adset")) {
      expect(s.parentKey).toBe(camp.key);
      expect(s.payload).not.toHaveProperty("daily_budget");
    }
    expect(r.totals.budgetPerAccount).toBe(0);
  });
  it("expand ABO: ad sets carry the budget", () => {
    const r = run({ existingCampaign: ex("ABO"), budget: { mode: "CBO", amount: 10, type: "daily" } });
    const sets = r.items.filter((i) => i.level === "adset");
    expect(sets).toHaveLength(2);
    expect(sets.every((s) => s.payload.daily_budget === 1000)).toBe(true);
    expect(r.items[0].payload).not.toHaveProperty("daily_budget");
  });
  it("without an existing one: special categories go to the campaign", () => {
    expect(run({}).items[0].payload.special_ad_categories).toEqual([]);
    expect(run({ specialAdCategories: ["HOUSING"] }).items[0].payload.special_ad_categories).toEqual(["HOUSING"]);
  });
  it("buildItemRows: the existing campaign starts as done with fb_id; children point to it", () => {
    const rows = buildItemRows("j", run({ existingCampaign: ex("CBO") }).items);
    expect(rows.campaign[0]).toMatchObject({ status: "done", fb_id: "120000000001" });
    expect(rows.adset[0].parent_id).toBe(rows.campaign[0].id);
    expect(rows.adset[0]).not.toHaveProperty("status");
  });
  it("runPublish saves the already completed campaign before the children", async () => {
    const rows = buildItemRows("j", run({ existingCampaign: ex("CBO") }).items);
    const seen: unknown[] = [];
    const store: PublishStore = { lock: async () => true, insert: async (r) => (seen.push(r[0].level + ":" + (r[0].status ?? "pending")), null), deleteItems: async () => true, finish: async () => true, revert: async () => {} };
    expect(await runPublish(store, "j", rows, 5)).toEqual({ ok: true });
    expect(seen).toEqual(["campaign:done", "adset:pending", "ad:pending"]);
  });
  it("live summary: 1 campaign even with campaignCount 3", () => {
    expect(liveSummary({ ...base, existingCampaign: ex("ABO") })).toMatchObject({ totalCampaigns: 1, totalAdsets: 2, adsets: 2, ads: 4, adsPerAdset: 2, perCampaign: 100 });
    expect(liveSummary({ ...base, existingCampaign: ex("CBO") })?.perCampaign).toBeNull();
    expect(liveSummary(base)).toMatchObject({ totalCampaigns: 3, perCampaign: 50 });
  });
});

describe("special category and existing campaign rules (schema)", () => {
  const parse = (o: object) => bulkConfigSchema.safeParse({ ...base, ...o });
  it("category requires a country and goes into the payload with the country", () => {
    expect(parse({ specialAdCategories: ["HOUSING"] }).success).toBe(false);
    expect(parse({ specialAdCategories: ["CREDIT"], specialAdCategoryCountry: ["BR"] }).success).toBe(false);
    expect(parse({ specialAdCategories: ["ONLINE_GAMBLING_AND_GAMING"], specialAdCategoryCountry: ["BR"] }).success).toBe(true);
    const p = run({ specialAdCategories: ["FINANCIAL_PRODUCTS_SERVICES"], specialAdCategoryCountry: ["BR", "PT"] }).items[0].payload;
    expect(p).toMatchObject({ special_ad_categories: ["FINANCIAL_PRODUCTS_SERVICES"], special_ad_category_country: ["BR", "PT"] });
    expect(run({}).items[0].payload).not.toHaveProperty("special_ad_category_country");
  });
  it("existing CBO: locked bid and lifetime budget requires an end", () => {
    expect(parse({ existingCampaign: { ...ex("CBO"), bidStrategy: "COST_CAP" } }).success).toBe(false);
    expect(parse({ existingCampaign: { ...ex("CBO"), lifetime: true } }).success).toBe(false);
    expect(parse({ existingCampaign: { ...ex("CBO"), lifetime: true }, schedule: { end: "2026-12-01" } }).success).toBe(true);
  });
});

describe("verifyExistingCampaign", () => {
  const g = (r: unknown) => (async () => r) as never;
  const ok = { account_id: "1", objective: "OUTCOME_TRAFFIC", daily_budget: "5000", bid_strategy: "LOWEST_COST_WITHOUT_CAP" };
  const cfg = (objective: BulkConfig["objective"], extra: Partial<Pick<BulkConfig, "bidStrategy" | "schedule">> = {}) => ({ objective, bidStrategy: "LOWEST_COST_WITHOUT_CAP" as const, ...extra });
  it("accepts a campaign of the account with the same type and objective", async () => {
    expect(await verifyExistingCampaign(g(ok), "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_TRAFFIC"))).toBeNull();
  });
  it("rejects a campaign from another account", async () => {
    expect(await verifyExistingCampaign(g({ ...ok, account_id: "2" }), "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_TRAFFIC"))).toMatch(/não pertence/);
  });
  it("rejects a diverging objective and type", async () => {
    expect(await verifyExistingCampaign(g(ok), "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_SALES"))).toMatch(/objetivo/);
    expect(await verifyExistingCampaign(g(ok), "t", undefined, "act_1", ex("ABO"), cfg("OUTCOME_TRAFFIC"))).toMatch(/CBO\/ABO/);
  });
  it("CBO: rejects a bid different from the campaign's", async () => {
    expect(await verifyExistingCampaign(g(ok), "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_TRAFFIC", { bidStrategy: "COST_CAP" }))).toMatch(/lance/);
  });
  it("lifetime budget requires an end date", async () => {
    const life = { ...ok, daily_budget: undefined, lifetime_budget: "9000" };
    expect(await verifyExistingCampaign(g(life), "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_TRAFFIC"))).toMatch(/data de término/);
    expect(await verifyExistingCampaign(g(life), "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_TRAFFIC", { schedule: { end: "2026-12-01" } }))).toBeNull();
  });
  it("Meta error rejects", async () => {
    const boom = (async () => { throw new Error("x"); }) as never;
    expect(await verifyExistingCampaign(boom, "t", undefined, "act_1", ex("CBO"), cfg("OUTCOME_TRAFFIC"))).toMatch(/Não foi possível/);
  });
});
