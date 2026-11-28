import { describe, expect, it } from "vitest";
import { expand } from "@/lib/bulk/expand";
import { buildTargeting, defaultTForm, propagatePixel } from "@/lib/bulk/plan";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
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
  it("aplica o deslocamento do fuso", () => {
    expect(wallToIso("2026-01-15T10:00", "America/Sao_Paulo")).toBe("2026-01-15T10:00:00-03:00");
    expect(wallToIso("2026-01-15T10:00", "Asia/Tokyo")).toBe("2026-01-15T10:00:00+09:00");
    expect(wallToIso("2026-01-15T10:00", "Asia/Kolkata")).toBe("2026-01-15T10:00:00+05:30");
  });
  it("respeita horário de verão", () => {
    expect(wallToIso("2026-07-01T09:30", "America/New_York")).toBe("2026-07-01T09:30:00-04:00");
    expect(wallToIso("2026-01-01T09:30", "America/New_York")).toBe("2026-01-01T09:30:00-05:00");
  });
  it("rejeita texto inválido", () => expect(() => wallToIso("amanhã", "UTC")).toThrow());
});

describe("expand: conjunto (passo 3)", () => {
  it("sem os campos novos o payload é o de antes", () => {
    const p = adsets({})[0].payload;
    expect(p).not.toHaveProperty("attribution_spec");
    expect(p).not.toHaveProperty("adset_schedule");
    expect(p.optimization_goal).toBe("OFFSITE_CONVERSIONS");
  });
  it("Maximizar valor: VALUE com pixel e PURCHASE (ignora outro evento)", () => {
    const p = adsets({ performanceGoal: "VALUE", conversionEvent: "LEAD" })[0].payload;
    expect(p.optimization_goal).toBe("VALUE");
    expect(p.promoted_object).toEqual({ pixel_id: "pxact_1", custom_event_type: "PURCHASE" });
  });
  it("atribuição vira attribution_spec sem janelas zeradas", () => {
    expect(adsets({ attribution: { click: 7, view: 1, engagedView: 0 } })[0].payload.attribution_spec).toEqual([
      { event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 },
    ]);
    expect(adsets({ attribution: { click: 1, view: 0, engagedView: 1 } })[0].payload.attribution_spec).toEqual([
      { event_type: "CLICK_THROUGH", window_days: 1 }, { event_type: "ENGAGED_VIDEO_VIEW", window_days: 1 },
    ]);
  });
  it("atribuição só em objetivos de conversão", () => {
    expect(adsets({ objective: "OUTCOME_TRAFFIC", attribution: { click: 7, view: 1, engagedView: 0 } })[0].payload).not.toHaveProperty("attribution_spec");
  });
  it("fuso de cada conta: mesma hora de parede, instantes diferentes", () => {
    const r = expand({ ...base, accounts: [acc("act_1"), acc("act_2")], schedule: { start: "2026-12-01T09:00", end: "2026-12-10T18:00", tz: "account" } }, ctx);
    const [a, b] = r.items.filter((i) => i.level === "adset").map((i) => i.payload);
    expect([a.start_time, a.end_time]).toEqual(["2026-12-01T09:00:00-03:00", "2026-12-10T18:00:00-03:00"]);
    expect([b.start_time, b.end_time]).toEqual(["2026-12-01T09:00:00+09:00", "2026-12-10T18:00:00+09:00"]);
  });
  it("fuso único usa São Paulo em todas as contas", () => {
    const r = expand({ ...base, accounts: [acc("act_2")], schedule: { start: "2026-12-01T09:00", tz: "single" } }, ctx);
    const p = r.items.find((i) => i.level === "adset")!.payload;
    expect(p.start_time).toBe("2026-12-01T09:00:00-03:00");
    expect(p).not.toHaveProperty("end_time");
  });
  it("rascunho antigo (sem tz) mantém o ISO como está", () => {
    expect(adsets({ schedule: { start: "2026-12-01T12:00:00.000Z" } })[0].payload.start_time).toBe("2026-12-01T12:00:00.000Z");
  });
  it("horários de veiculação", () => {
    const p = adsets({ budget: { mode: "CBO", amount: 50, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { days: [1, 2, 3], startHour: 8, endHour: 22 } } })[0].payload;
    expect(p.pacing_type).toEqual(["day_parting"]);
    expect(p.adset_schedule).toEqual([{ start_minute: 480, end_minute: 1320, days: [1, 2, 3], timezone_type: "ADVERTISER" }]);
  });
  it("públicos personalizados excluídos por conta", () => {
    const t = adsets({ accounts: [acc("act_1", { excludedAudienceIds: ["7"], customAudienceIds: ["9"] })] })[0].payload.targeting as Record<string, unknown>;
    expect(t.excluded_custom_audiences).toEqual([{ id: "7" }]);
    expect(t.custom_audiences).toEqual([{ id: "9" }]);
  });
});

describe("schema do passo 3", () => {
  it("VALUE só em Vendas", () => {
    expect(bulkConfigSchema.safeParse({ ...base, performanceGoal: "VALUE" }).success).toBe(true);
    expect(bulkConfigSchema.safeParse({ ...base, objective: "OUTCOME_LEADS", performanceGoal: "VALUE" }).success).toBe(false);
  });
  it("horários exigem orçamento total + término", () => {
    const hours = { days: [1], startHour: 8, endHour: 20 };
    expect(bulkConfigSchema.safeParse({ ...base, schedule: { end: "2026-12-10T18:00", tz: "account", hours } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours } }).success).toBe(true);
    // a tela não deixa ligar horários sem vitalício + término (trocar para Diário desliga); o schema continua recusando
    expect(stepIssue(2, { ...base, schedule: { hours } })).toBeNull();
  });
  it("janela de atribuição inválida é rejeitada", () => {
    expect(bulkConfigSchema.safeParse({ ...base, attribution: { click: 3, view: 1, engagedView: 0 } }).success).toBe(false);
  });
});

describe("buildTargeting: controles e avançadas", () => {
  const T = (p: object) => buildTargeting({ ...defaultTForm, ...p });
  it("padrão não ganha chaves novas", () => {
    expect(Object.keys(T({})).sort()).toEqual(["age_max", "age_min", "geo_locations", "targeting_automation"]);
  });
  it("exclusão de local, idiomas e interesses excluídos", () => {
    const t = T({ excludedGeo: [{ type: "region", key: "3847", name: "SP" }, { type: "country", key: "PT", name: "Portugal" }], locales: [{ id: 6, name: "Inglês" }, { id: 24, name: "Português" }], excludedInterests: [{ id: "1", name: "Moda" }] });
    expect(t.excluded_geo_locations).toEqual({ countries: ["PT"], regions: [{ key: "3847", name: "SP" }] });
    expect(t.locales).toEqual([6, 24]);
    expect(t.exclusions).toEqual({ interests: [{ id: "1", name: "Moda" }] });
  });
  it("faixa sugerida só com Advantage+", () => {
    expect(T({ ageRange: [25, 40] })).not.toHaveProperty("age_range");
    expect(T({ advantage: true, ageRange: [25, 40] }).age_range).toEqual([25, 40]);
  });
  it("dispositivos, sistema e Wi-Fi", () => {
    expect(T({ devices: ["mobile", "desktop"] })).not.toHaveProperty("device_platforms");
    expect(T({ devices: ["desktop"] }).device_platforms).toEqual(["desktop"]);
    const ios = T({ os: "ios", devices: ["desktop"] });
    expect([ios.device_platforms, ios.user_os]).toEqual([["mobile"], ["iOS"]]);
    expect(T({ os: "android" }).user_os).toEqual(["Android"]);
    const wifi = T({ wifiOnly: true });
    expect([wifi.device_platforms, wifi.wireless_carrier]).toEqual([["mobile"], ["Wifi"]]);
    expect(T({ os: "all" })).not.toHaveProperty("user_os");
  });
});

describe("propagatePixel", () => {
  const list = [{ adAccountId: "a" }, { adAccountId: "b" }, { adAccountId: "c", pixelId: "keep" }, { adAccountId: "d" }];
  const pix = (id: string) => (id === "d" ? ["other"] : ["p1", "keep"]);
  it("preenche só contas sem pixel que têm o mesmo pixel", () => {
    expect(propagatePixel(list, pix, "a", "p1").map((x) => x.pixelId)).toEqual(["p1", "p1", "keep", undefined]);
  });
  it("limpar o pixel não mexe nas outras", () => {
    expect(propagatePixel(list, pix, "c", undefined).map((x) => x.pixelId)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe("revisão: meta x lance, Advantage+, agendamento", () => {
  const ok = (o: object) => bulkConfigSchema.safeParse({ ...base, ...o }).success;
  it("ROAS mínimo exige VALUE; VALUE exige Mais resultados ou ROAS", () => {
    expect(ok({ bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2 })).toBe(false);
    expect(ok({ bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2, performanceGoal: "VALUE" })).toBe(true);
    expect(ok({ bidStrategy: "COST_CAP", bidAmount: 5, performanceGoal: "VALUE" })).toBe(false);
    expect(ok({ bidStrategy: "COST_CAP", bidAmount: 5, performanceGoal: "CONVERSIONS" })).toBe(true);
    expect(stepIssue(1, { bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2, accounts: base.accounts, creatives: ["a"], campaignCount: 1, adSetsPerCampaign: 1, adsPerCreative: 1 })).toMatch(/ROAS mínimo exige/);
    expect(stepIssue(1, { bidStrategy: "COST_CAP", bidAmount: 5, performanceGoal: "VALUE", accounts: base.accounts, creatives: ["a"], campaignCount: 1, adSetsPerCampaign: 1, adsPerCreative: 1 })).toMatch(/só aceita/);
  });
  it("Advantage+: idade mínima até 25 e faixa ordenada", () => {
    const adv = { targeting_automation: { advantage_audience: 1 } };
    expect(ok({ targeting: { ...adv, age_min: 30 } })).toBe(false);
    expect(ok({ targeting: { ...adv, age_min: 25, age_range: [30, 20] } })).toBe(false);
    expect(ok({ targeting: { ...adv, age_min: 25, age_range: [25, 40] } })).toBe(true);
    expect(ok({ targeting: { targeting_automation: { advantage_audience: 0 }, age_min: 30 } })).toBe(true);
  });
  it("agendamento com tz valida formato e término > início", () => {
    expect(ok({ schedule: { tz: "account", start: "2026-12-01T09:00" } })).toBe(true);
    expect(ok({ schedule: { tz: "account", start: "2026-12-01T09:00:00Z" } })).toBe(false);
    expect(ok({ schedule: { tz: "single", end: "amanhã" } })).toBe(false);
    expect(ok({ schedule: { tz: "single", start: "2026-12-02T09:00", end: "2026-12-01T09:00" } })).toBe(false);
  });
  it("conta sem fuso: aviso nomeando a conta e uso de São Paulo", () => {
    const r = expand({ ...base, schedule: { tz: "account", start: "2026-12-01T09:00" } }, { ...ctx, accountTimezones: {} });
    expect(r.warnings).toEqual(["L1: sem fuso cadastrado, usando America/Sao_Paulo."]);
    expect(r.items.find((i) => i.level === "adset")!.payload.start_time).toBe("2026-12-01T09:00:00-03:00");
  });
  it("expand não lança com data inválida", () => {
    expect(() => expand({ ...base, schedule: { tz: "account", start: "lixo" } }, ctx)).not.toThrow();
  });
});
