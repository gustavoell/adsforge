import { describe, expect, it } from "vitest";
import { expand } from "@/lib/bulk/expand";
import { buildTargeting, defaultTForm, propagatePixel, hasDetailedExclusions } from "@/lib/bulk/plan";
import { bulkConfigSchema, targetsEU, type BulkConfig } from "@/lib/bulk/schema";
import { stepIssue } from "@/lib/bulk/wizard";
import { wallToIso } from "@/lib/tz";

const acc = (id: string, extra: object = {}) => ({ adAccountId: id, pageId: "p1", pixelId: "px" + id, ...extra });
const base: BulkConfig = {
  accounts: [acc("act_1")], objective: "OUTCOME_SALES",
  budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: ["a"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "C", adset: "S", ad: "A" }, activateOnPublish: false,
};
const ctx = {
  accountNames: { act_1: "L1", act_2: "L2" }, accountCurrencies: { act_1: "BRL", act_2: "BRL" },
  accountTimezones: { act_1: "America/Sao_Paulo", act_2: "Asia/Tokyo" }, creativeNames: { a: "va" }, now: new Date("2026-11-22T12:00:00Z"),
};
const adsets = (o: Partial<BulkConfig>) => expand({ ...base, ...o }, ctx).items.filter((i) => i.level === "adset");

describe("wallToIso", () => {
  it("applies the timezone offset", () => {
    expect(wallToIso("2026-01-15T10:00", "America/Sao_Paulo")).toBe("2026-01-15T10:00:00-03:00");
    expect(wallToIso("2026-01-15T10:00", "Asia/Tokyo")).toBe("2026-01-15T10:00:00+09:00");
    expect(wallToIso("2026-01-15T10:00", "Asia/Kolkata")).toBe("2026-01-15T10:00:00+05:30");
  });
  it("respects daylight saving time", () => {
    expect(wallToIso("2026-07-01T09:30", "America/New_York")).toBe("2026-07-01T09:30:00-04:00");
    expect(wallToIso("2026-01-01T09:30", "America/New_York")).toBe("2026-01-01T09:30:00-05:00");
  });
  it("rejects invalid text", () => expect(() => wallToIso("amanhã", "UTC")).toThrow());
});

describe("expand: ad set (step 3)", () => {
  it("without the new fields the payload is the previous one", () => {
    const p = adsets({})[0].payload;
    expect(p).not.toHaveProperty("attribution_spec");
    expect(p).not.toHaveProperty("adset_schedule");
    expect(p.optimization_goal).toBe("OFFSITE_CONVERSIONS");
  });
  it("Maximize value: VALUE with pixel and PURCHASE (ignores another event)", () => {
    const p = adsets({ performanceGoal: "VALUE", conversionEvent: "LEAD" })[0].payload;
    expect(p.optimization_goal).toBe("VALUE");
    expect(p.promoted_object).toEqual({ pixel_id: "pxact_1", custom_event_type: "PURCHASE" });
  });
  it("attribution becomes attribution_spec without zeroed windows", () => {
    expect(adsets({ attribution: { click: 7, view: 1, engagedView: 0 } })[0].payload.attribution_spec).toEqual([
      { event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 },
    ]);
    expect(adsets({ attribution: { click: 1, view: 0, engagedView: 1 } })[0].payload.attribution_spec).toEqual([
      { event_type: "CLICK_THROUGH", window_days: 1 }, { event_type: "ENGAGED_VIDEO_VIEW", window_days: 1 },
    ]);
  });
  it("attribution only on conversion objectives", () => {
    expect(adsets({ objective: "OUTCOME_TRAFFIC", attribution: { click: 7, view: 1, engagedView: 0 } })[0].payload).not.toHaveProperty("attribution_spec");
  });
  it("each account timezone: same wall time, different instants", () => {
    const r = expand({ ...base, accounts: [acc("act_1"), acc("act_2")], schedule: { start: "2026-12-01T09:00", end: "2026-12-10T18:00", tz: "account" } }, ctx);
    const [a, b] = r.items.filter((i) => i.level === "adset").map((i) => i.payload);
    expect([a.start_time, a.end_time]).toEqual(["2026-12-01T09:00:00-03:00", "2026-12-10T18:00:00-03:00"]);
    expect([b.start_time, b.end_time]).toEqual(["2026-12-01T09:00:00+09:00", "2026-12-10T18:00:00+09:00"]);
  });
  it("single timezone uses São Paulo for every account", () => {
    const r = expand({ ...base, accounts: [acc("act_2")], schedule: { start: "2026-12-01T09:00", tz: "single" } }, ctx);
    const p = r.items.find((i) => i.level === "adset")!.payload;
    expect(p.start_time).toBe("2026-12-01T09:00:00-03:00");
    expect(p).not.toHaveProperty("end_time");
  });
  it("old draft (without tz) keeps the ISO as is", () => {
    expect(adsets({ schedule: { start: "2026-12-01T12:00:00.000Z" } })[0].payload.start_time).toBe("2026-12-01T12:00:00.000Z");
  });
  it("delivery hours", () => {
    const hours = { tz: "ADVERTISER" as const, blocks: [{ days: [1, 2, 3], startHour: 8, endHour: 22 }] };
    const p = adsets({ budget: { mode: "CBO", amount: 50, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours } })[0].payload;
    expect(p.pacing_type).toEqual(["day_parting"]);
    expect(p.adset_schedule).toEqual([{ start_minute: 480, end_minute: 1320, days: [1, 2, 3], timezone_type: "ADVERTISER" }]);
  });
  it("hours grid: one block per range in the chosen timezone; empty grid goes without day_parting", () => {
    const lifetime = { budget: { mode: "CBO" as const, amount: 50, type: "lifetime" as const } };
    const blocks = [{ days: [0, 6], startHour: 0, endHour: 6 }, { days: [1], startHour: 9, endHour: 12 }];
    const p = adsets({ ...lifetime, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { tz: "USER", blocks } } })[0].payload;
    expect(p.adset_schedule).toEqual([{ start_minute: 0, end_minute: 360, days: [0, 6], timezone_type: "USER" }, { start_minute: 540, end_minute: 720, days: [1], timezone_type: "USER" }]);
    const empty = adsets({ ...lifetime, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { tz: "USER", blocks: [] } } })[0].payload;
    expect(empty).not.toHaveProperty("pacing_type");
    expect(empty).not.toHaveProperty("adset_schedule");
  });
  it("ad set spend limits only on CBO, daily or lifetime according to the budget", () => {
    const lim = { adsetSpendMin: 10, adsetSpendMax: 20.5 };
    expect(adsets({ budget: { mode: "CBO", amount: 50, type: "daily", ...lim } })[0].payload).toMatchObject({ daily_min_spend_target: 1000, daily_spend_cap: 2050 });
    const total = adsets({ budget: { mode: "CBO", amount: 50, type: "lifetime", ...lim }, schedule: { end: "2026-12-10T18:00", tz: "account" } })[0].payload;
    expect(total).toMatchObject({ lifetime_min_spend_target: 1000, lifetime_spend_cap: 2050 });
    expect(total).not.toHaveProperty("daily_spend_cap");
    const abo = adsets({ budget: { mode: "ABO", amount: 50, type: "daily", ...lim } })[0].payload;
    expect(abo).not.toHaveProperty("daily_min_spend_target");
    expect(abo).not.toHaveProperty("daily_spend_cap");
  });
  it("empty ad set name becomes [criativo]_CJ01, CJ02...", () => {
    expect(adsets({ adSetsPerCampaign: 2, naming: { ...base.naming, adset: " " } }).map((i) => i.name)).toEqual(["va_CJ01", "va_CJ02"]);
  });
  it("excluded custom audiences per account", () => {
    const t = adsets({ accounts: [acc("act_1", { excludedAudienceIds: ["7"], customAudienceIds: ["9"] })] })[0].payload.targeting as Record<string, unknown>;
    expect(t.excluded_custom_audiences).toEqual([{ id: "7" }]);
    expect(t.custom_audiences).toEqual([{ id: "9" }]);
  });
});

describe("step 3 schema", () => {
  it("VALUE only on Sales", () => {
    expect(bulkConfigSchema.safeParse({ ...base, performanceGoal: "VALUE" }).success).toBe(true);
    expect(bulkConfigSchema.safeParse({ ...base, objective: "OUTCOME_LEADS", performanceGoal: "VALUE" }).success).toBe(false);
  });
  it("hours require lifetime budget + end", () => {
    const hours = { tz: "ADVERTISER" as const, blocks: [{ days: [1], startHour: 8, endHour: 20 }] };
    expect(bulkConfigSchema.safeParse({ ...base, schedule: { end: "2026-12-10T18:00", tz: "account", hours } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours } }).success).toBe(true);
    // the screen does not allow enabling hours without lifetime + end (switching to Daily turns it off); the schema still rejects
    expect(stepIssue(2, { ...base, schedule: { hours } })).toBeNull();
  });
  it("old draft with single-block hours is still valid", () => {
    const p = bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { days: [1], startHour: 8, endHour: 20 } } });
    expect(p.success && p.data.schedule?.hours).toEqual({ tz: "ADVERTISER", blocks: [{ days: [1], startHour: 8, endHour: 20 }] });
  });
  it("invalid attribution window is rejected", () => {
    expect(bulkConfigSchema.safeParse({ ...base, attribution: { click: 3, view: 1, engagedView: 0 } }).success).toBe(false);
  });
  it("spend limits: the minimum must be lower than the maximum", () => {
    expect(bulkConfigSchema.safeParse({ ...base, budget: { ...base.budget, adsetSpendMin: 20, adsetSpendMax: 10 } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, budget: { ...base.budget, adsetSpendMin: 5, adsetSpendMax: 10 } }).success).toBe(true);
  });
});

describe("expand: ad and new variables", () => {
  const ads = (o: Partial<BulkConfig>, c: Parameters<typeof expand>[1] = ctx) => expand({ ...base, ...o }, c).items.filter((i) => i.level === "ad");
  it("AdsForge variables in URL parameters are encoded; Facebook and unknown ones stay intact", () => {
    const urlTags = "c={{conta_nome}}&cj={{adset}}&s={{sequencial:01}}&o={{objetivo}}&d={{ano}}-{{mes}}-{{dia}}T{{hora}}:{{minuto}}&p={{pagina}}&f={{campaign.id}}&x={{nada}}";
    const [a, b] = ads({ urlTags, adsPerCreative: 2 }, { ...ctx, accountNames: { act_1: "Loja & Cia" }, pageNames: { p1: "Página 1" } });
    expect(a.payload.urlTags).toBe("c=Loja%20%26%20Cia&cj=01&s=01&o=OUTCOME_SALES&d=2026-11-22T09:00&p=P%C3%A1gina%201&f={{campaign.id}}&x={{nada}}");
    expect(b.payload.urlTags).toContain("s=02");
  });
  it("Advantage+ Creative and Multi-Advertiser always in the payload (empty = everything off)", () => {
    expect(ads({})[0].payload).toMatchObject({ creativeFeatures: {}, multiAdvertiser: false });
    expect(ads({ creativeFeatures: { relevantComments: true }, multiAdvertiser: true })[0].payload).toMatchObject({ creativeFeatures: { relevantComments: true }, multiAdvertiser: true });
  });
  it("{hoje:HH}, {hoje:mm} and {pagina} in names; objective with the Meta code", () => {
    const r = expand({ ...base, naming: { ...base.naming, campaign: "{hoje:AAAA}-{hoje:HH}h{hoje:mm}|{pagina}|{objetivo}" } }, { ...ctx, pageNames: { p1: "Página 1" } });
    expect(r.items[0].name).toBe("2026-09h00|Página 1|OUTCOME_SALES");
  });
  it("URL without a scheme gets https://; without a domain or with another scheme it is still rejected", () => {
    const url = (u: string) => bulkConfigSchema.safeParse({ ...base, texts: { ...base.texts, url: u } });
    const p = url("www.site.com/x?y=1");
    expect(p.success && p.data.texts.url).toBe("https://www.site.com/x?y=1");
    for (const bad of ["abc", "ftp://a.com", "http://a b"]) expect(url(bad).success).toBe(false);
  });
});

describe("buildTargeting: controls and advanced", () => {
  const T = (p: object) => buildTargeting({ ...defaultTForm, ...p });
  it("default gets no new keys", () => {
    expect(Object.keys(T({})).sort()).toEqual(["age_max", "age_min", "geo_locations", "targeting_automation"]);
  });
  it("location exclusion and languages; excluded interests from an old draft are ignored (Meta discontinued detailed exclusions)", () => {
    const t = T({ excludedGeo: [{ type: "region", key: "3847", name: "SP" }, { type: "country", key: "PT", name: "Portugal" }], locales: [{ id: 6, name: "Inglês" }, { id: 24, name: "Português" }], excludedInterests: [{ id: "1", name: "Moda" }] });
    expect(t.excluded_geo_locations).toEqual({ countries: ["PT"], regions: [{ key: "3847", name: "SP" }] });
    expect(t.locales).toEqual([6, 24]);
    expect(t).not.toHaveProperty("exclusions");
  });
  it("behaviors together with interests; country groups in country_groups (only the ones verified without the EU skip the DSA)", () => {
    const t = T({ interests: [{ id: "1", name: "Moda" }], behaviors: [{ id: "7", name: "Frequent Travelers" }], excludedBehaviors: [{ id: "8", name: "X" }], geo: [{ type: "country_group", key: "europe", name: "Europa" }, { type: "country", key: "BR", name: "Brasil" }] });
    expect(t.flexible_spec).toEqual([{ interests: [{ id: "1", name: "Moda" }], behaviors: [{ id: "7", name: "Frequent Travelers" }] }]);
    expect(t).not.toHaveProperty("exclusions");
    expect(t.geo_locations).toEqual({ countries: ["BR"], country_groups: ["europe"] });
    expect(targetsEU(t)).toBe(true);
    expect(targetsEU(T({ geo: [{ type: "country_group", key: "worldwide", name: "No mundo todo" }] }))).toBe(true);
    const group = (key: string) => targetsEU(T({ geo: [{ type: "country_group", key, name: key }] }));
    for (const eu of ["south_america", "africa", "caribbean", "asia", "north_america", "emerging_markets", "oceania"]) expect(group(eu), eu).toBe(true); // outside the verified list counts as EU
    for (const outside of ["mercosur", "nafta", "gcc", "central_america"]) expect(group(outside), outside).toBe(false);
  });
  it("suggested range only with Advantage+", () => {
    expect(T({ ageRange: [25, 40] })).not.toHaveProperty("age_range");
    expect(T({ advantage: true, ageRange: [25, 40] }).age_range).toEqual([25, 40]);
  });
  it("devices, OS and Wi-Fi", () => {
    expect(T({ devices: ["mobile", "desktop"] })).not.toHaveProperty("device_platforms");
    expect(T({ devices: ["desktop"] }).device_platforms).toEqual(["desktop"]);
    const ios = T({ os: "ios", devices: ["desktop"] });
    expect([ios.device_platforms, ios.user_os]).toEqual([["mobile"], ["iOS"]]);
    expect(T({ os: "android" }).user_os).toEqual(["Android"]);
    const wifi = T({ wifiOnly: true });
    expect([wifi.device_platforms, wifi.wireless_carrier]).toEqual([["mobile"], ["Wifi"]]);
    expect(T({ os: "all" })).not.toHaveProperty("user_os");
  });
  it("discontinued exclusions notice only with excluded interests or behaviors", () => {
    expect(hasDetailedExclusions(defaultTForm)).toBe(false);
    expect(hasDetailedExclusions({ ...defaultTForm, excludedInterests: [] })).toBe(false);
    expect(hasDetailedExclusions({ ...defaultTForm, excludedBehaviors: [{ id: "8", name: "X" }] })).toBe(true);
  });
});

describe("expand: targeting on v27", () => {
  const targetingOf = (targeting: Record<string, unknown>, o: Partial<BulkConfig> = {}) => adsets({ targeting: { geo_locations: { countries: ["BR"] }, ...targeting }, ...o })[0].payload.targeting as Record<string, unknown>;
  it("old draft or saved audience with exclusions does not send them; excluded_custom_audiences stays", () => {
    const t = adsets({ targeting: { geo_locations: { countries: ["BR"] }, exclusions: { interests: [{ id: "1", name: "Moda" }] } }, accounts: [acc("act_1", { excludedAudienceIds: ["77"] })] })[0].payload.targeting as Record<string, unknown>;
    expect(t).not.toHaveProperty("exclusions");
    expect(t.excluded_custom_audiences).toEqual([{ id: "77" }]);
  });
  it("sales with restricted OS or device turns off device expansion, keeping the rest of targeting_automation", () => {
    const ios = buildTargeting({ ...defaultTForm, advantage: true, os: "ios" });
    expect(targetingOf(ios).targeting_automation).toEqual({ advantage_audience: 1, individual_setting: { device: 0 } });
    expect(targetingOf({ device_platforms: ["mobile"], targeting_automation: { advantage_audience: 0, individual_setting: { age: 1 } } }).targeting_automation)
      .toEqual({ advantage_audience: 0, individual_setting: { age: 1, device: 0 } });
  });
  it("without OS/device restriction, outside sales or with a special category it does not send device", () => {
    const noDevice = (t: Record<string, unknown>) => expect((t.targeting_automation as { individual_setting?: unknown } | undefined)?.individual_setting).toBeUndefined();
    noDevice(targetingOf(buildTargeting(defaultTForm)));
    noDevice(targetingOf({ user_os: [], targeting_automation: { advantage_audience: 0 } }));
    noDevice(targetingOf(buildTargeting({ ...defaultTForm, devices: ["desktop"] }))); // the expansion is to other mobile devices
    noDevice(targetingOf({ user_os: ["iOS"] }, { objective: "OUTCOME_TRAFFIC" }));
    noDevice(targetingOf({ user_os: ["iOS"] }, { specialAdCategories: ["HOUSING"], specialAdCategoryCountry: ["BR"] }));
  });
  it("explicit device choice in the saved audience is respected", () => {
    expect(targetingOf({ user_os: ["Android"], targeting_automation: { individual_setting: { device: 1 } } }).targeting_automation).toEqual({ individual_setting: { device: 1 } });
    expect(targetingOf({ user_os: ["Android"], targeting_automation: { individual_setting: "x" } }).targeting_automation).toEqual({ individual_setting: { device: 0 } }); // draft garbage does not break the job
  });
});

describe("propagatePixel", () => {
  const list = [{ adAccountId: "a" }, { adAccountId: "b" }, { adAccountId: "c", pixelId: "keep" }, { adAccountId: "d" }];
  const pix = (id: string) => (id === "d" ? ["other"] : ["p1", "keep"]);
  it("fills only accounts without a pixel that have the same pixel", () => {
    expect(propagatePixel(list, pix, "a", "p1").map((x) => x.pixelId)).toEqual(["p1", "p1", "keep", undefined]);
  });
  it("clearing the pixel does not touch the others", () => {
    expect(propagatePixel(list, pix, "c", undefined).map((x) => x.pixelId)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe("review: goal x bid, Advantage+, schedule", () => {
  const ok = (o: object) => bulkConfigSchema.safeParse({ ...base, ...o }).success;
  it("minimum ROAS requires VALUE; VALUE requires Most results or ROAS", () => {
    expect(ok({ bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2 })).toBe(false);
    expect(ok({ bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2, performanceGoal: "VALUE" })).toBe(true);
    expect(ok({ bidStrategy: "COST_CAP", bidAmount: 5, performanceGoal: "VALUE" })).toBe(false);
    expect(ok({ bidStrategy: "COST_CAP", bidAmount: 5, performanceGoal: "CONVERSIONS" })).toBe(true);
    expect(stepIssue(1, { bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2, accounts: base.accounts, creatives: ["a"], campaignCount: 1, adSetsPerCampaign: 1, adsPerCreative: 1 })).toMatch(/ROAS mínimo exige/);
    expect(stepIssue(1, { bidStrategy: "COST_CAP", bidAmount: 5, performanceGoal: "VALUE", accounts: base.accounts, creatives: ["a"], campaignCount: 1, adSetsPerCampaign: 1, adsPerCreative: 1 })).toMatch(/só aceita/);
  });
  it("Advantage+: minimum age up to 25 and ordered range", () => {
    const adv = { targeting_automation: { advantage_audience: 1 } };
    expect(ok({ targeting: { ...adv, age_min: 30 } })).toBe(false);
    expect(ok({ targeting: { ...adv, age_min: 25, age_range: [30, 20] } })).toBe(false);
    expect(ok({ targeting: { ...adv, age_min: 25, age_range: [25, 40] } })).toBe(true);
    expect(ok({ targeting: { targeting_automation: { advantage_audience: 0 }, age_min: 30 } })).toBe(true);
  });
  it("schedule with tz validates format and end > start", () => {
    expect(ok({ schedule: { tz: "account", start: "2026-12-01T09:00" } })).toBe(true);
    expect(ok({ schedule: { tz: "account", start: "2026-12-01T09:00:00Z" } })).toBe(false);
    expect(ok({ schedule: { tz: "single", end: "amanhã" } })).toBe(false);
    expect(ok({ schedule: { tz: "single", start: "2026-12-02T09:00", end: "2026-12-01T09:00" } })).toBe(false);
  });
  it("account without timezone: notice naming the account and São Paulo is used", () => {
    const r = expand({ ...base, schedule: { tz: "account", start: "2026-12-01T09:00" } }, { ...ctx, accountTimezones: {} });
    expect(r.warnings).toEqual(["L1: sem fuso cadastrado, usando America/Sao_Paulo."]);
    expect(r.items.find((i) => i.level === "adset")!.payload.start_time).toBe("2026-12-01T09:00:00-03:00");
  });
  it("expand does not throw on an invalid date", () => {
    expect(() => expand({ ...base, schedule: { tz: "account", start: "lixo" } }, ctx)).not.toThrow();
  });
});
