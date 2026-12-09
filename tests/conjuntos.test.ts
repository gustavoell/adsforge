import { describe, expect, it } from "vitest";
import { expand } from "@/lib/bulk/expand";
import { buildTargeting, defaultTForm, propagatePixel, temExclusoesDetalhadas } from "@/lib/bulk/plan";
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
    const hours = { tz: "ADVERTISER" as const, blocks: [{ days: [1, 2, 3], startHour: 8, endHour: 22 }] };
    const p = adsets({ budget: { mode: "CBO", amount: 50, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours } })[0].payload;
    expect(p.pacing_type).toEqual(["day_parting"]);
    expect(p.adset_schedule).toEqual([{ start_minute: 480, end_minute: 1320, days: [1, 2, 3], timezone_type: "ADVERTISER" }]);
  });
  it("grade de horários: um bloco por faixa no fuso escolhido; grade vazia vai sem day_parting", () => {
    const lifetime = { budget: { mode: "CBO" as const, amount: 50, type: "lifetime" as const } };
    const blocks = [{ days: [0, 6], startHour: 0, endHour: 6 }, { days: [1], startHour: 9, endHour: 12 }];
    const p = adsets({ ...lifetime, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { tz: "USER", blocks } } })[0].payload;
    expect(p.adset_schedule).toEqual([{ start_minute: 0, end_minute: 360, days: [0, 6], timezone_type: "USER" }, { start_minute: 540, end_minute: 720, days: [1], timezone_type: "USER" }]);
    const vazio = adsets({ ...lifetime, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { tz: "USER", blocks: [] } } })[0].payload;
    expect(vazio).not.toHaveProperty("pacing_type");
    expect(vazio).not.toHaveProperty("adset_schedule");
  });
  it("limites de gasto do conjunto só em CBO, diário ou total conforme o orçamento", () => {
    const lim = { adsetSpendMin: 10, adsetSpendMax: 20.5 };
    expect(adsets({ budget: { mode: "CBO", amount: 50, type: "daily", ...lim } })[0].payload).toMatchObject({ daily_min_spend_target: 1000, daily_spend_cap: 2050 });
    const total = adsets({ budget: { mode: "CBO", amount: 50, type: "lifetime", ...lim }, schedule: { end: "2026-12-10T18:00", tz: "account" } })[0].payload;
    expect(total).toMatchObject({ lifetime_min_spend_target: 1000, lifetime_spend_cap: 2050 });
    expect(total).not.toHaveProperty("daily_spend_cap");
    const abo = adsets({ budget: { mode: "ABO", amount: 50, type: "daily", ...lim } })[0].payload;
    expect(abo).not.toHaveProperty("daily_min_spend_target");
    expect(abo).not.toHaveProperty("daily_spend_cap");
  });
  it("nome do conjunto vazio vira [criativo]_CJ01, CJ02...", () => {
    expect(adsets({ adSetsPerCampaign: 2, naming: { ...base.naming, adset: " " } }).map((i) => i.name)).toEqual(["va_CJ01", "va_CJ02"]);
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
    const hours = { tz: "ADVERTISER" as const, blocks: [{ days: [1], startHour: 8, endHour: 20 }] };
    expect(bulkConfigSchema.safeParse({ ...base, schedule: { end: "2026-12-10T18:00", tz: "account", hours } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours } }).success).toBe(true);
    // a tela não deixa ligar horários sem vitalício + término (trocar para Diário desliga); o schema continua recusando
    expect(stepIssue(2, { ...base, schedule: { hours } })).toBeNull();
  });
  it("rascunho antigo com horários de um bloco só continua válido", () => {
    const p = bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" }, schedule: { end: "2026-12-10T18:00", tz: "account", hours: { days: [1], startHour: 8, endHour: 20 } } });
    expect(p.success && p.data.schedule?.hours).toEqual({ tz: "ADVERTISER", blocks: [{ days: [1], startHour: 8, endHour: 20 }] });
  });
  it("janela de atribuição inválida é rejeitada", () => {
    expect(bulkConfigSchema.safeParse({ ...base, attribution: { click: 3, view: 1, engagedView: 0 } }).success).toBe(false);
  });
  it("limites de gasto: o mínimo precisa ser menor que o máximo", () => {
    expect(bulkConfigSchema.safeParse({ ...base, budget: { ...base.budget, adsetSpendMin: 20, adsetSpendMax: 10 } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, budget: { ...base.budget, adsetSpendMin: 5, adsetSpendMax: 10 } }).success).toBe(true);
  });
});

describe("expand: anúncio e variáveis novas", () => {
  const ads = (o: Partial<BulkConfig>, c: Parameters<typeof expand>[1] = ctx) => expand({ ...base, ...o }, c).items.filter((i) => i.level === "ad");
  it("variáveis do AdsForge nos parâmetros de URL vão codificadas; as do Facebook e as desconhecidas ficam intactas", () => {
    const urlTags = "c={{conta_nome}}&cj={{adset}}&s={{sequencial:01}}&o={{objetivo}}&d={{ano}}-{{mes}}-{{dia}}T{{hora}}:{{minuto}}&p={{pagina}}&f={{campaign.id}}&x={{nada}}";
    const [a, b] = ads({ urlTags, adsPerCreative: 2 }, { ...ctx, accountNames: { act_1: "Loja & Cia" }, pageNames: { p1: "Página 1" } });
    expect(a.payload.urlTags).toBe("c=Loja%20%26%20Cia&cj=01&s=01&o=OUTCOME_SALES&d=2026-11-22T09:00&p=P%C3%A1gina%201&f={{campaign.id}}&x={{nada}}");
    expect(b.payload.urlTags).toContain("s=02");
  });
  it("Advantage+ Creative e Multi-Advertiser sempre no payload (vazio = tudo desligado)", () => {
    expect(ads({})[0].payload).toMatchObject({ creativeFeatures: {}, multiAdvertiser: false });
    expect(ads({ creativeFeatures: { relevantComments: true }, multiAdvertiser: true })[0].payload).toMatchObject({ creativeFeatures: { relevantComments: true }, multiAdvertiser: true });
  });
  it("{hoje:HH}, {hoje:mm} e {pagina} nos nomes; objetivo com o código da Meta", () => {
    const r = expand({ ...base, naming: { ...base.naming, campaign: "{hoje:AAAA}-{hoje:HH}h{hoje:mm}|{pagina}|{objetivo}" } }, { ...ctx, pageNames: { p1: "Página 1" } });
    expect(r.items[0].name).toBe("2026-09h00|Página 1|OUTCOME_SALES");
  });
  it("URL sem esquema ganha https://; sem domínio ou com outro esquema continua recusada", () => {
    const url = (u: string) => bulkConfigSchema.safeParse({ ...base, texts: { ...base.texts, url: u } });
    const p = url("www.site.com/x?y=1");
    expect(p.success && p.data.texts.url).toBe("https://www.site.com/x?y=1");
    for (const ruim of ["abc", "ftp://a.com", "http://a b"]) expect(url(ruim).success).toBe(false);
  });
});

describe("buildTargeting: controles e avançadas", () => {
  const T = (p: object) => buildTargeting({ ...defaultTForm, ...p });
  it("padrão não ganha chaves novas", () => {
    expect(Object.keys(T({})).sort()).toEqual(["age_max", "age_min", "geo_locations", "targeting_automation"]);
  });
  it("exclusão de local e idiomas; interesses excluídos de rascunho antigo são ignorados (a Meta descontinuou as exclusões detalhadas)", () => {
    const t = T({ excludedGeo: [{ type: "region", key: "3847", name: "SP" }, { type: "country", key: "PT", name: "Portugal" }], locales: [{ id: 6, name: "Inglês" }, { id: 24, name: "Português" }], excludedInterests: [{ id: "1", name: "Moda" }] });
    expect(t.excluded_geo_locations).toEqual({ countries: ["PT"], regions: [{ key: "3847", name: "SP" }] });
    expect(t.locales).toEqual([6, 24]);
    expect(t).not.toHaveProperty("exclusions");
  });
  it("comportamentos junto dos interesses; grupos de países em country_groups (só os conferidos sem UE dispensam o DSA)", () => {
    const t = T({ interests: [{ id: "1", name: "Moda" }], behaviors: [{ id: "7", name: "Frequent Travelers" }], excludedBehaviors: [{ id: "8", name: "X" }], geo: [{ type: "country_group", key: "europe", name: "Europa" }, { type: "country", key: "BR", name: "Brasil" }] });
    expect(t.flexible_spec).toEqual([{ interests: [{ id: "1", name: "Moda" }], behaviors: [{ id: "7", name: "Frequent Travelers" }] }]);
    expect(t).not.toHaveProperty("exclusions");
    expect(t.geo_locations).toEqual({ countries: ["BR"], country_groups: ["europe"] });
    expect(targetsEU(t)).toBe(true);
    expect(targetsEU(T({ geo: [{ type: "country_group", key: "worldwide", name: "No mundo todo" }] }))).toBe(true);
    const grupo = (key: string) => targetsEU(T({ geo: [{ type: "country_group", key, name: key }] }));
    for (const ue of ["south_america", "africa", "caribbean", "asia", "north_america", "emerging_markets", "oceania"]) expect(grupo(ue), ue).toBe(true); // fora da lista conferida conta como UE
    for (const fora of ["mercosur", "nafta", "gcc", "central_america"]) expect(grupo(fora), fora).toBe(false);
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
  it("aviso de exclusões descontinuadas só com interesses ou comportamentos excluídos", () => {
    expect(temExclusoesDetalhadas(defaultTForm)).toBe(false);
    expect(temExclusoesDetalhadas({ ...defaultTForm, excludedInterests: [] })).toBe(false);
    expect(temExclusoesDetalhadas({ ...defaultTForm, excludedBehaviors: [{ id: "8", name: "X" }] })).toBe(true);
  });
});

describe("expand: segmentação na v27", () => {
  const alvo = (targeting: Record<string, unknown>, o: Partial<BulkConfig> = {}) => adsets({ targeting: { geo_locations: { countries: ["BR"] }, ...targeting }, ...o })[0].payload.targeting as Record<string, unknown>;
  it("rascunho ou público salvo antigo com exclusions não as envia; excluded_custom_audiences continua", () => {
    const t = adsets({ targeting: { geo_locations: { countries: ["BR"] }, exclusions: { interests: [{ id: "1", name: "Moda" }] } }, accounts: [acc("act_1", { excludedAudienceIds: ["77"] })] })[0].payload.targeting as Record<string, unknown>;
    expect(t).not.toHaveProperty("exclusions");
    expect(t.excluded_custom_audiences).toEqual([{ id: "77" }]);
  });
  it("vendas com sistema ou dispositivo restrito desliga a expansão de dispositivo, mantendo o resto do targeting_automation", () => {
    const ios = buildTargeting({ ...defaultTForm, advantage: true, os: "ios" });
    expect(alvo(ios).targeting_automation).toEqual({ advantage_audience: 1, individual_setting: { device: 0 } });
    expect(alvo({ device_platforms: ["mobile"], targeting_automation: { advantage_audience: 0, individual_setting: { age: 1 } } }).targeting_automation)
      .toEqual({ advantage_audience: 0, individual_setting: { age: 1, device: 0 } });
  });
  it("sem restrição de sistema/dispositivo, fora de vendas ou com categoria especial não manda device", () => {
    const semDevice = (t: Record<string, unknown>) => expect((t.targeting_automation as { individual_setting?: unknown } | undefined)?.individual_setting).toBeUndefined();
    semDevice(alvo(buildTargeting(defaultTForm)));
    semDevice(alvo({ user_os: [], targeting_automation: { advantage_audience: 0 } }));
    semDevice(alvo(buildTargeting({ ...defaultTForm, devices: ["desktop"] }))); // a expansão é para outros dispositivos móveis
    semDevice(alvo({ user_os: ["iOS"] }, { objective: "OUTCOME_TRAFFIC" }));
    semDevice(alvo({ user_os: ["iOS"] }, { specialAdCategories: ["HOUSING"], specialAdCategoryCountry: ["BR"] }));
  });
  it("escolha explícita de device no público salvo é respeitada", () => {
    expect(alvo({ user_os: ["Android"], targeting_automation: { individual_setting: { device: 1 } } }).targeting_automation).toEqual({ individual_setting: { device: 1 } });
    expect(alvo({ user_os: ["Android"], targeting_automation: { individual_setting: "x" } }).targeting_automation).toEqual({ individual_setting: { device: 0 } }); // lixo de rascunho não derruba o lote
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
