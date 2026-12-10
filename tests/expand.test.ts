import { describe, expect, it } from "vitest";
import { bulkConfigSchema, DSA_MSG, type BulkConfig } from "@/lib/bulk/schema";
import { expand } from "@/lib/bulk/expand";

const acc = (id: string, extra: object = {}) => ({ adAccountId: id, pageId: "p1", pixelId: "px" + id, ...extra });
const base: BulkConfig = {
  accounts: [acc("act_1")],
  objective: "OUTCOME_TRAFFIC",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  creatives: ["a", "b", "c"],
  campaignCount: 1,
  campaignsPerCreative: 1,
  adSetsPerCampaign: 1,
  adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "{conta} C{campanha_n}", adset: "S{conjunto_n}", ad: "{criativo} A{anuncio_n}" },
  activateOnPublish: false,
};
const ctx = {
  accountNames: { act_1: "Loja 1", act_2: "Loja 2", act_3: "Loja 3" },
  accountCurrencies: { act_1: "BRL", act_2: "BRL", act_3: "JPY" },
  accountTimezones: { act_1: "America/Sao_Paulo", act_2: "America/Sao_Paulo", act_3: "Asia/Tokyo" },
  creativeNames: { a: "va", b: "vb", c: "vc", d: "vd", e: "ve" },
  now: new Date("2026-11-22T12:00:00Z"),
};
const run = (o: Partial<BulkConfig>) => expand({ ...base, ...o }, ctx);
const t = (o: Partial<BulkConfig>) => run(o).totals;
const of = (r: ReturnType<typeof run>, level: string) => r.items.filter((i) => i.level === level);

describe("expand: multiplication", () => {
  it("CAMPAIGN, 2 contas", () => {
    const r = run({ accounts: [acc("act_1"), acc("act_2")], creativeLevel: "CAMPAIGN", campaignsPerCreative: 2 });
    expect(r.totals).toMatchObject({ campaigns: 12, adsets: 12, ads: 12 });
  });
  it("AD", () => {
    expect(t({ adSetsPerCampaign: 2 })).toMatchObject({ campaigns: 1, adsets: 2, ads: 6 });
  });
  it("ADSET", () => {
    expect(t({ creativeLevel: "ADSET", campaignCount: 2 })).toMatchObject({ campaigns: 2, adsets: 6, ads: 6 });
  });
  it("GROUPS", () => {
    const r = run({ creativeLevel: "GROUPS", creatives: ["a", "b", "c", "d", "e"], groups: [["a", "b"], ["c", "d", "e"]] });
    expect(r.totals).toMatchObject({ campaigns: 1, adsets: 2, ads: 5 });
  });
});

describe("expand: payloads", () => {
  it("urlTags goes into the ad payload; when missing it does not show up", () => {
    expect(of(run({ urlTags: "utm_source=facebook&utm_content={{ad.name}}" }), "ad")[0].payload).toMatchObject({ urlTags: "utm_source=facebook&utm_content={{ad.name}}" });
    expect(of(run({}), "ad")[0].payload).not.toHaveProperty("urlTags");
    expect(bulkConfigSchema.safeParse({ ...base, urlTags: "a\nb" }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, urlTags: "x".repeat(1001) }).success).toBe(false);
  });
  it("{{sequencial:XX}} starts at 1 with width equal to the number of X; a number is still the start", () => {
    const tags = of(run({ urlTags: "a={{sequencial:XX}}&b={{sequencial:XXX}}&c={{sequencial:05}}&d={{sequencial}}&e={{sequencial:xx}}" }), "ad").map((i) => i.payload.urlTags);
    expect(tags).toEqual(["a=01&b=001&c=05&d=1&e=01", "a=02&b=002&c=06&d=2&e=02", "a=03&b=003&c=07&d=3&e=03"]);
  });
  it("Messenger: messenger_home and story are dropped; without a position Messenger leaves the list; with no platform at all, rejects", () => {
    const targetingOf = (t: object) => of(run({ targeting: { geo_locations: { countries: ["BR"] }, ...t } }), "adset")[0].payload.targeting;
    expect(targetingOf({ publisher_platforms: ["facebook", "messenger"], facebook_positions: ["feed", "story"], messenger_positions: ["messenger_home", "story"] }))
      .toEqual({ geo_locations: { countries: ["BR"] }, publisher_platforms: ["facebook"], facebook_positions: ["feed", "story"] });
    expect(targetingOf({ publisher_platforms: ["messenger"], messenger_positions: ["sponsored_messages", "story"] })).toMatchObject({ publisher_platforms: ["messenger"], messenger_positions: ["sponsored_messages"] });
    expect(targetingOf({ publisher_platforms: ["facebook"], facebook_positions: ["feed"] })).toEqual({ geo_locations: { countries: ["BR"] }, publisher_platforms: ["facebook"], facebook_positions: ["feed"] });
    const messengerOnly = { geo_locations: { countries: ["BR"] }, publisher_platforms: ["messenger"], messenger_positions: ["messenger_home"] };
    expect(() => run({ targeting: messengerOnly })).toThrow(/Posicionamentos inválidos/);
    expect(messengerOnly).toEqual({ geo_locations: { countries: ["BR"] }, publisher_platforms: ["messenger"], messenger_positions: ["messenger_home"] }); // the config is not modified
  });
  it("existing campaign with an empty name template (the draft does not keep its name) uses the real name", () => {
    const r = run({ existingCampaign: { id: "120000000001", name: "Black Friday", budgetMode: "ABO" }, naming: { ...base.naming, campaign: "" } });
    expect(of(r, "campaign").map((i) => [i.name, i.payload.name])).toEqual([["Black Friday", "Black Friday"]]);
    expect(r.warnings).toEqual([]);
  });
  it("empty ad name template uses the creative name", () => {
    const r = run({ naming: { ...base.naming, ad: "" } });
    expect(of(r, "ad").map((i) => i.name)).toEqual(["va", "vb", "vc"]);
  });
  it("CBO: budget only on the campaign", () => {
    const r = run({});
    expect(of(r, "campaign")[0].payload).toMatchObject({ daily_budget: 5000, bid_strategy: "LOWEST_COST_WITHOUT_CAP" });
    expect(of(r, "adset")[0].payload).not.toHaveProperty("daily_budget");
  });
  it("ABO: budget only on the ad set", () => {
    const r = run({ budget: { mode: "ABO", amount: 20, type: "daily" } });
    expect(of(r, "campaign")[0].payload).not.toHaveProperty("daily_budget");
    expect(of(r, "adset")[0].payload).toMatchObject({ daily_budget: 2000, bid_strategy: "LOWEST_COST_WITHOUT_CAP" });
  });
  it("PAUSED by default, ACTIVE if activateOnPublish", () => {
    expect(run({}).items.every((i) => i.payload.status === "PAUSED")).toBe(true);
    expect(run({ activateOnPublish: true }).items.every((i) => i.payload.status === "ACTIVE")).toBe(true);
  });
  it("ads parentKey points to an existing ad set", () => {
    const r = run({ adSetsPerCampaign: 2 });
    const adsets = new Set(of(r, "adset").map((i) => i.key));
    expect(of(r, "ad").every((a) => a.parentKey && adsets.has(a.parentKey))).toBe(true);
    expect(of(r, "adset")[0].key).toBe("act_1:c1:s1");
  });
  it("currency per account: BRL x JPY", () => {
    const r = run({ accounts: [acc("act_1"), acc("act_3")] });
    const [c1, c3] = of(r, "campaign");
    expect(c1.payload.daily_budget).toBe(5000);
    expect(c3.payload.daily_budget).toBe(50);
  });
  it("account without currency throws a pt-BR error", () => {
    expect(() => expand({ ...base, accounts: [acc("act_9")] }, { ...ctx, accountNames: { act_9: "X" } })).toThrow(/act_9/);
  });
  it("MIN_ROAS produces bid_constraints", () => {
    const r = run({ bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2.5 });
    expect(of(r, "campaign")[0].payload).not.toHaveProperty("bid_constraints");
    expect(of(r, "adset")[0].payload.bid_constraints).toEqual({ roas_average_floor: 25000 });
  });
  it("COST_CAP: bid_amount always on the ad set (CBO and ABO)", () => {
    for (const mode of ["CBO", "ABO"] as const) {
      const r = run({ bidStrategy: "COST_CAP", bidAmount: 10, budget: { mode, amount: 20, type: "daily" } });
      expect(of(r, "adset")[0].payload.bid_amount).toBe(1000);
      expect(of(r, "campaign")[0].payload).not.toHaveProperty("bid_amount");
    }
  });
  it("ABO: campaign with is_adset_budget_sharing_enabled false; CBO without", () => {
    const abo = run({ budget: { mode: "ABO", amount: 20, type: "daily" } });
    expect(of(abo, "campaign")[0].payload.is_adset_budget_sharing_enabled).toBe(false);
    expect(of(run({}), "campaign")[0].payload).not.toHaveProperty("is_adset_budget_sharing_enabled");
  });
  it("empty account url falls back to texts.url", () => {
    const r = run({ accounts: [acc("act_1", { url: "" })] });
    expect(of(r, "ad")[0].payload.url).toBe("https://x.com");
  });
  it("targeting is not shared between ad sets", () => {
    const r = run({ adSetsPerCampaign: 2 });
    const [a, b] = of(r, "adset");
    expect(a.payload.targeting).not.toBe(b.payload.targeting);
  });
  it("SALES: pixel and event; custom audiences", () => {
    const r = run({ objective: "OUTCOME_SALES", accounts: [acc("act_1", { customAudienceIds: ["9"] })] });
    const p = of(r, "adset")[0].payload;
    expect(p).toMatchObject({ optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { pixel_id: "pxact_1", custom_event_type: "PURCHASE" }, billing_event: "IMPRESSIONS" });
    expect((p.targeting as { custom_audiences: unknown }).custom_audiences).toEqual([{ id: "9" }]);
  });
  it("names and totals.budgetPerAccount", () => {
    const r = run({ adSetsPerCampaign: 2, budget: { mode: "ABO", amount: 20, type: "daily" } });
    expect(of(r, "campaign")[0].name).toBe("Loja 1 C1");
    expect(of(r, "ad")[0].name).toBe("va A1");
    expect(r.totals.budgetPerAccount).toBe(40);
    expect(t({}).budgetPerAccount).toBe(50);
  });
  it("DSA: beneficiary and payer on the ad set only when targeting reaches the EU", () => {
    const dsa = { beneficiary: "Loja X", payor: "Agência Y" };
    const eu = run({ dsa, targeting: { geo_locations: { countries: ["BR", "FR"] } } });
    expect(of(eu, "adset")[0].payload).toMatchObject({ dsa_beneficiary: "Loja X", dsa_payor: "Agência Y" });
    expect(of(eu, "campaign")[0].payload).not.toHaveProperty("dsa_beneficiary");
    const outside = of(run({ dsa }), "adset")[0].payload; // base: BR only
    expect(outside).not.toHaveProperty("dsa_beneficiary");
    // city in the EU: detected by country, but the internal country is not sent to Meta
    const paris = of(run({ dsa, targeting: { geo_locations: { cities: [{ key: "2", name: "Paris", country: "FR" }] } } }), "adset")[0].payload;
    expect(paris).toMatchObject({ dsa_beneficiary: "Loja X" });
    expect((paris.targeting as { geo_locations: { cities: unknown[] } }).geo_locations.cities).toEqual([{ key: "2", name: "Paris" }]);
    expect(outside).not.toHaveProperty("dsa_payor");
    // neighborhood also loses the internal country
    const neighborhood = of(run({ dsa, targeting: { geo_locations: { neighborhoods: [{ key: "7", name: "Marais", country: "FR" }] } } }), "adset")[0].payload;
    expect(neighborhood).toMatchObject({ dsa_beneficiary: "Loja X", targeting: { geo_locations: { neighborhoods: [{ key: "7", name: "Marais" }] } } });
  });
  it("manual placement with nothing checked is rejected", () => {
    const r = bulkConfigSchema.safeParse({ ...base, targeting: { ...base.targeting, publisher_platforms: [] } });
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toContain("Posicionamentos inválidos: Selecione pelo menos um posicionamento válido");
    expect(bulkConfigSchema.safeParse({ ...base, targeting: { ...base.targeting, publisher_platforms: ["facebook"], facebook_positions: ["feed"] } }).success).toBe(true);
  });
  it("{criativos}: campaign with the 1st creative, ad set with its own in brackets, ad with its own", () => {
    const r = run({ adsPerCreative: 2, creatives: ["a", "b"], naming: { campaign: "C {criativos}", adset: "S {criativos}", ad: "A {criativos}" } });
    expect(of(r, "campaign")[0].name).toBe("C va");
    expect(of(r, "adset")[0].name).toBe("S [va][vb]");
    expect(of(r, "ad").map((i) => i.name)).toEqual(["A [va]", "A [va]", "A [vb]", "A [vb]"]);
  });
  it("truncated name becomes a warning", () => {
    const r = run({ naming: { ...base.naming, campaign: "x".repeat(500) } });
    expect(r.warnings.length).toBe(1);
    expect(r.warnings[0]).toMatch(/truncado/i);
  });
});

describe("bulkConfigSchema", () => {
  it("accepts base", () => expect(bulkConfigSchema.safeParse(base).success).toBe(true));
  it("SALES without pixel is rejected naming the account", () => {
    const r = bulkConfigSchema.safeParse({ ...base, objective: "OUTCOME_SALES", accounts: [{ adAccountId: "act_1", pageId: "p" }] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("act_1");
  });
  it("COST_CAP requires bidAmount; MIN_ROAS requires roasGoal", () => {
    expect(bulkConfigSchema.safeParse({ ...base, bidStrategy: "COST_CAP" }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, bidStrategy: "LOWEST_COST_WITH_MIN_ROAS" }).success).toBe(false);
  });
  it("lifetime requires schedule.end", () => {
    expect(bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" } }).success).toBe(false);
  });
  it("GROUPS must cover each creative once", () => {
    const g = (groups: string[][]) => bulkConfigSchema.safeParse({ ...base, creativeLevel: "GROUPS", groups }).success;
    expect(g([["a", "b"], ["c"]])).toBe(true);
    expect(g([["a", "b"]])).toBe(false);
    expect(g([["a", "b"], ["b", "c"]])).toBe(false);
  });
  it("absurd campaignCount is rejected quickly", () => {
    const t0 = Date.now();
    expect(bulkConfigSchema.safeParse({ ...base, campaignCount: 1e8 }).success).toBe(false);
    expect(Date.now() - t0).toBeLessThan(200);
  });
  it("URLs must be http(s)", () => {
    expect(bulkConfigSchema.safeParse({ ...base, texts: { ...base.texts, url: "ftp://x" } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, accounts: [acc("act_1", { url: "abc" })] }).success).toBe(false);
  });
  it("repeated creatives and groups outside the selection are rejected", () => {
    expect(bulkConfigSchema.safeParse({ ...base, creatives: ["a", "a"] }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, creativeLevel: "GROUPS", creatives: ["a", "b"], groups: [["a", "z"]] }).success).toBe(false);
  });
  it("caps at 5000 ads", () => {
    expect(bulkConfigSchema.safeParse({ ...base, campaignCount: 100, adSetsPerCampaign: 20 }).success).toBe(false);
  });
  it("DSA: EU requires beneficiary and payer (1–512, no surrounding spaces)", () => {
    const eu = { ...base, targeting: { geo_locations: { cities: [{ key: "1", name: "Paris", country: "FR" }] } } };
    expect(bulkConfigSchema.safeParse(eu).error?.issues.map((i) => i.message)).toContain(DSA_MSG);
    expect(bulkConfigSchema.safeParse({ ...eu, dsa: { beneficiary: "X", payor: "  " } }).error?.issues[0].message).toBe(DSA_MSG);
    expect(bulkConfigSchema.safeParse({ ...eu, dsa: { beneficiary: "X", payor: "y".repeat(513) } }).success).toBe(false);
    expect(bulkConfigSchema.parse({ ...eu, dsa: { beneficiary: " X ", payor: "Y" } }).dsa).toEqual({ beneficiary: "X", payor: "Y" });
    expect(bulkConfigSchema.safeParse(base).success).toBe(true); // outside the EU it stays optional
  });
});

describe("new name variables", () => {
  const nctx = { ...ctx, accountRealNames: { act_1: "Loja Um", act_2: "Loja Dois" }, accountNicknames: { act_1: "L1" }, accountFbIds: { act_1: "act_1234567", act_2: "99" }, jobId: "12345678-aaaa-bbbb-cccc-1234567890ab" };
  const go = (o: Partial<BulkConfig>) => expand({ ...base, ...o }, nctx).items;
  it("conta, apelido, conta_id, pixel, orcamento, lote, estrutura, paises", () => {
    const items = go({
      accounts: [acc("act_1"), acc("act_2")],
      naming: { campaign: "{conta}|{apelido}|{conta_id}|{pixel}|{orcamento}|{lote}|{estrutura}|{paises}", adset: "{seq_global}", ad: "{seq_global}" },
      adSetsPerCampaign: 3, creatives: ["a", "b"],
      targeting: { geo_locations: { countries: ["BR", "US"] } },
    });
    const c = items.filter((i) => i.level === "campaign").map((i) => i.name);
    expect(c[0]).toBe("Loja Um|L1|234567|pxact_1|CBO|12345678|1-3-6|BR-US");
    expect(c[1]).toBe("Loja Dois|Loja Dois|99|pxact_2|CBO|12345678|1-3-6|BR-US");
  });
  it("lote becomes a placeholder without a job", () => {
    expect(expand({ ...base, naming: { ...base.naming, campaign: "{lote}" } }, ctx).items[0].name).toBe("lote");
  });
  it("seq_global runs across the whole job, per level", () => {
    const items = go({ accounts: [acc("act_1"), acc("act_2")], campaignCount: 2, naming: { campaign: "{seq_global}", adset: "{seq_global}", ad: "{seq_global}" } });
    expect(items.filter((i) => i.level === "campaign").map((i) => i.name)).toEqual(["1", "2", "3", "4"]);
    const ads = items.filter((i) => i.level === "ad").map((i) => Number(i.name));
    expect(ads).toEqual(ads.map((_, i) => i + 1));
  });
  it("scheduled date, current date, seqStart and custom", () => {
    const items = go({
      schedule: { start: "2026-12-31T23:30:00-03:00" },
      naming: { campaign: "{data:DD_MM_AA}|{hoje:DD_MM_AA}|{n}|{x:o}", adset: "S", ad: "A", seqStart: "01", custom: { o: "BF" } },
    });
    expect(items[0].name).toBe("31_12_26|22_11_26|01|BF");
  });
  it("schema accepts seqStart and custom and rejects an invalid name", () => {
    const n = { campaign: "a", adset: "b", ad: "c" };
    expect(bulkConfigSchema.shape.naming.safeParse({ ...n, seqStart: "01", custom: { oferta_1: "x" } }).success).toBe(true);
    expect(bulkConfigSchema.shape.naming.safeParse({ ...n, custom: { "Ofer ta": "x" } }).success).toBe(false);
    expect(bulkConfigSchema.shape.naming.safeParse({ ...n, seqStart: "a" }).success).toBe(false);
  });
});
