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

describe("expand: multiplicação", () => {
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
  it("urlTags vai no payload do anúncio; ausente não aparece", () => {
    expect(of(run({ urlTags: "utm_source=facebook&utm_content={{ad.name}}" }), "ad")[0].payload).toMatchObject({ urlTags: "utm_source=facebook&utm_content={{ad.name}}" });
    expect(of(run({}), "ad")[0].payload).not.toHaveProperty("urlTags");
    expect(bulkConfigSchema.safeParse({ ...base, urlTags: "a\nb" }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, urlTags: "x".repeat(1001) }).success).toBe(false);
  });
  it("{{sequencial:XX}} começa em 1 com a largura igual ao número de X; número continua sendo o início", () => {
    const tags = of(run({ urlTags: "a={{sequencial:XX}}&b={{sequencial:XXX}}&c={{sequencial:05}}&d={{sequencial}}&e={{sequencial:xx}}" }), "ad").map((i) => i.payload.urlTags);
    expect(tags).toEqual(["a=01&b=001&c=05&d=1&e=01", "a=02&b=002&c=06&d=2&e=02", "a=03&b=003&c=07&d=3&e=03"]);
  });
  it("Messenger: messenger_home e story saem; sem posição o Messenger sai da lista; sem plataforma nenhuma, recusa", () => {
    const alvo = (t: object) => of(run({ targeting: { geo_locations: { countries: ["BR"] }, ...t } }), "adset")[0].payload.targeting;
    expect(alvo({ publisher_platforms: ["facebook", "messenger"], facebook_positions: ["feed", "story"], messenger_positions: ["messenger_home", "story"] }))
      .toEqual({ geo_locations: { countries: ["BR"] }, publisher_platforms: ["facebook"], facebook_positions: ["feed", "story"] });
    expect(alvo({ publisher_platforms: ["messenger"], messenger_positions: ["sponsored_messages", "story"] })).toMatchObject({ publisher_platforms: ["messenger"], messenger_positions: ["sponsored_messages"] });
    expect(alvo({ publisher_platforms: ["facebook"], facebook_positions: ["feed"] })).toEqual({ geo_locations: { countries: ["BR"] }, publisher_platforms: ["facebook"], facebook_positions: ["feed"] });
    const so = { geo_locations: { countries: ["BR"] }, publisher_platforms: ["messenger"], messenger_positions: ["messenger_home"] };
    expect(() => run({ targeting: so })).toThrow(/Posicionamentos inválidos/);
    expect(so).toEqual({ geo_locations: { countries: ["BR"] }, publisher_platforms: ["messenger"], messenger_positions: ["messenger_home"] }); // o config não é alterado
  });
  it("campanha existente com o modelo de nome vazio (o rascunho não guarda o nome dela) usa o nome real", () => {
    const r = run({ existingCampaign: { id: "120000000001", name: "Black Friday", budgetMode: "ABO" }, naming: { ...base.naming, campaign: "" } });
    expect(of(r, "campaign").map((i) => [i.name, i.payload.name])).toEqual([["Black Friday", "Black Friday"]]);
    expect(r.warnings).toEqual([]);
  });
  it("modelo de nome do anúncio vazio usa o nome do criativo", () => {
    const r = run({ naming: { ...base.naming, ad: "" } });
    expect(of(r, "ad").map((i) => i.name)).toEqual(["va", "vb", "vc"]);
  });
  it("CBO: orçamento só na campanha", () => {
    const r = run({});
    expect(of(r, "campaign")[0].payload).toMatchObject({ daily_budget: 5000, bid_strategy: "LOWEST_COST_WITHOUT_CAP" });
    expect(of(r, "adset")[0].payload).not.toHaveProperty("daily_budget");
  });
  it("ABO: orçamento só no conjunto", () => {
    const r = run({ budget: { mode: "ABO", amount: 20, type: "daily" } });
    expect(of(r, "campaign")[0].payload).not.toHaveProperty("daily_budget");
    expect(of(r, "adset")[0].payload).toMatchObject({ daily_budget: 2000, bid_strategy: "LOWEST_COST_WITHOUT_CAP" });
  });
  it("PAUSED por padrão, ACTIVE se activateOnPublish", () => {
    expect(run({}).items.every((i) => i.payload.status === "PAUSED")).toBe(true);
    expect(run({ activateOnPublish: true }).items.every((i) => i.payload.status === "ACTIVE")).toBe(true);
  });
  it("parentKey dos anúncios aponta para conjunto existente", () => {
    const r = run({ adSetsPerCampaign: 2 });
    const adsets = new Set(of(r, "adset").map((i) => i.key));
    expect(of(r, "ad").every((a) => a.parentKey && adsets.has(a.parentKey))).toBe(true);
    expect(of(r, "adset")[0].key).toBe("act_1:c1:s1");
  });
  it("moeda por conta: BRL x JPY", () => {
    const r = run({ accounts: [acc("act_1"), acc("act_3")] });
    const [c1, c3] = of(r, "campaign");
    expect(c1.payload.daily_budget).toBe(5000);
    expect(c3.payload.daily_budget).toBe(50);
  });
  it("conta sem moeda lança erro pt-BR", () => {
    expect(() => expand({ ...base, accounts: [acc("act_9")] }, { ...ctx, accountNames: { act_9: "X" } })).toThrow(/act_9/);
  });
  it("MIN_ROAS gera bid_constraints", () => {
    const r = run({ bidStrategy: "LOWEST_COST_WITH_MIN_ROAS", roasGoal: 2.5 });
    expect(of(r, "campaign")[0].payload).not.toHaveProperty("bid_constraints");
    expect(of(r, "adset")[0].payload.bid_constraints).toEqual({ roas_average_floor: 25000 });
  });
  it("COST_CAP: bid_amount sempre no conjunto (CBO e ABO)", () => {
    for (const mode of ["CBO", "ABO"] as const) {
      const r = run({ bidStrategy: "COST_CAP", bidAmount: 10, budget: { mode, amount: 20, type: "daily" } });
      expect(of(r, "adset")[0].payload.bid_amount).toBe(1000);
      expect(of(r, "campaign")[0].payload).not.toHaveProperty("bid_amount");
    }
  });
  it("ABO: campanha com is_adset_budget_sharing_enabled false; CBO sem", () => {
    const abo = run({ budget: { mode: "ABO", amount: 20, type: "daily" } });
    expect(of(abo, "campaign")[0].payload.is_adset_budget_sharing_enabled).toBe(false);
    expect(of(run({}), "campaign")[0].payload).not.toHaveProperty("is_adset_budget_sharing_enabled");
  });
  it("url vazia da conta cai no texts.url", () => {
    const r = run({ accounts: [acc("act_1", { url: "" })] });
    expect(of(r, "ad")[0].payload.url).toBe("https://x.com");
  });
  it("targeting não é compartilhado entre conjuntos", () => {
    const r = run({ adSetsPerCampaign: 2 });
    const [a, b] = of(r, "adset");
    expect(a.payload.targeting).not.toBe(b.payload.targeting);
  });
  it("SALES: pixel e evento; públicos personalizados", () => {
    const r = run({ objective: "OUTCOME_SALES", accounts: [acc("act_1", { customAudienceIds: ["9"] })] });
    const p = of(r, "adset")[0].payload;
    expect(p).toMatchObject({ optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { pixel_id: "pxact_1", custom_event_type: "PURCHASE" }, billing_event: "IMPRESSIONS" });
    expect((p.targeting as { custom_audiences: unknown }).custom_audiences).toEqual([{ id: "9" }]);
  });
  it("nomes e totals.budgetPerAccount", () => {
    const r = run({ adSetsPerCampaign: 2, budget: { mode: "ABO", amount: 20, type: "daily" } });
    expect(of(r, "campaign")[0].name).toBe("Loja 1 C1");
    expect(of(r, "ad")[0].name).toBe("va A1");
    expect(r.totals.budgetPerAccount).toBe(40);
    expect(t({}).budgetPerAccount).toBe(50);
  });
  it("DSA: beneficiário e pagador no conjunto só quando a segmentação alcança a UE", () => {
    const dsa = { beneficiary: "Loja X", payor: "Agência Y" };
    const ue = run({ dsa, targeting: { geo_locations: { countries: ["BR", "FR"] } } });
    expect(of(ue, "adset")[0].payload).toMatchObject({ dsa_beneficiary: "Loja X", dsa_payor: "Agência Y" });
    expect(of(ue, "campaign")[0].payload).not.toHaveProperty("dsa_beneficiary");
    const fora = of(run({ dsa }), "adset")[0].payload; // base: só BR
    expect(fora).not.toHaveProperty("dsa_beneficiary");
    // cidade na UE: detecta pelo país, mas o país interno não vai para a Meta
    const paris = of(run({ dsa, targeting: { geo_locations: { cities: [{ key: "2", name: "Paris", country: "FR" }] } } }), "adset")[0].payload;
    expect(paris).toMatchObject({ dsa_beneficiary: "Loja X" });
    expect((paris.targeting as { geo_locations: { cities: unknown[] } }).geo_locations.cities).toEqual([{ key: "2", name: "Paris" }]);
    expect(fora).not.toHaveProperty("dsa_payor");
    // bairro também perde o país interno
    const bairro = of(run({ dsa, targeting: { geo_locations: { neighborhoods: [{ key: "7", name: "Marais", country: "FR" }] } } }), "adset")[0].payload;
    expect(bairro).toMatchObject({ dsa_beneficiary: "Loja X", targeting: { geo_locations: { neighborhoods: [{ key: "7", name: "Marais" }] } } });
  });
  it("posicionamento manual sem nada marcado é recusado", () => {
    const r = bulkConfigSchema.safeParse({ ...base, targeting: { ...base.targeting, publisher_platforms: [] } });
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toContain("Posicionamentos inválidos: Selecione pelo menos um posicionamento válido");
    expect(bulkConfigSchema.safeParse({ ...base, targeting: { ...base.targeting, publisher_platforms: ["facebook"], facebook_positions: ["feed"] } }).success).toBe(true);
  });
  it("{criativos}: campanha com o 1º criativo, conjunto com os dele entre colchetes, anúncio com o seu", () => {
    const r = run({ adsPerCreative: 2, creatives: ["a", "b"], naming: { campaign: "C {criativos}", adset: "S {criativos}", ad: "A {criativos}" } });
    expect(of(r, "campaign")[0].name).toBe("C va");
    expect(of(r, "adset")[0].name).toBe("S [va][vb]");
    expect(of(r, "ad").map((i) => i.name)).toEqual(["A [va]", "A [va]", "A [vb]", "A [vb]"]);
  });
  it("nome truncado vira warning", () => {
    const r = run({ naming: { ...base.naming, campaign: "x".repeat(500) } });
    expect(r.warnings.length).toBe(1);
    expect(r.warnings[0]).toMatch(/truncado/i);
  });
});

describe("bulkConfigSchema", () => {
  it("aceita base", () => expect(bulkConfigSchema.safeParse(base).success).toBe(true));
  it("SALES sem pixel é rejeitado com a conta", () => {
    const r = bulkConfigSchema.safeParse({ ...base, objective: "OUTCOME_SALES", accounts: [{ adAccountId: "act_1", pageId: "p" }] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("act_1");
  });
  it("COST_CAP exige bidAmount; MIN_ROAS exige roasGoal", () => {
    expect(bulkConfigSchema.safeParse({ ...base, bidStrategy: "COST_CAP" }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, bidStrategy: "LOWEST_COST_WITH_MIN_ROAS" }).success).toBe(false);
  });
  it("lifetime exige schedule.end", () => {
    expect(bulkConfigSchema.safeParse({ ...base, budget: { mode: "CBO", amount: 5, type: "lifetime" } }).success).toBe(false);
  });
  it("GROUPS deve cobrir cada criativo uma vez", () => {
    const g = (groups: string[][]) => bulkConfigSchema.safeParse({ ...base, creativeLevel: "GROUPS", groups }).success;
    expect(g([["a", "b"], ["c"]])).toBe(true);
    expect(g([["a", "b"]])).toBe(false);
    expect(g([["a", "b"], ["b", "c"]])).toBe(false);
  });
  it("campaignCount absurdo é rejeitado rápido", () => {
    const t0 = Date.now();
    expect(bulkConfigSchema.safeParse({ ...base, campaignCount: 1e8 }).success).toBe(false);
    expect(Date.now() - t0).toBeLessThan(200);
  });
  it("URLs precisam ser http(s)", () => {
    expect(bulkConfigSchema.safeParse({ ...base, texts: { ...base.texts, url: "ftp://x" } }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, accounts: [acc("act_1", { url: "abc" })] }).success).toBe(false);
  });
  it("criativos repetidos e grupos fora da seleção são rejeitados", () => {
    expect(bulkConfigSchema.safeParse({ ...base, creatives: ["a", "a"] }).success).toBe(false);
    expect(bulkConfigSchema.safeParse({ ...base, creativeLevel: "GROUPS", creatives: ["a", "b"], groups: [["a", "z"]] }).success).toBe(false);
  });
  it("limita 5000 anúncios", () => {
    expect(bulkConfigSchema.safeParse({ ...base, campaignCount: 100, adSetsPerCampaign: 20 }).success).toBe(false);
  });
  it("DSA: UE exige beneficiário e pagador (1–512, sem espaços nas pontas)", () => {
    const ue = { ...base, targeting: { geo_locations: { cities: [{ key: "1", name: "Paris", country: "FR" }] } } };
    expect(bulkConfigSchema.safeParse(ue).error?.issues.map((i) => i.message)).toContain(DSA_MSG);
    expect(bulkConfigSchema.safeParse({ ...ue, dsa: { beneficiary: "X", payor: "  " } }).error?.issues[0].message).toBe(DSA_MSG);
    expect(bulkConfigSchema.safeParse({ ...ue, dsa: { beneficiary: "X", payor: "y".repeat(513) } }).success).toBe(false);
    expect(bulkConfigSchema.parse({ ...ue, dsa: { beneficiary: " X ", payor: "Y" } }).dsa).toEqual({ beneficiary: "X", payor: "Y" });
    expect(bulkConfigSchema.safeParse(base).success).toBe(true); // fora da UE continua opcional
  });
});

describe("variáveis de nome novas", () => {
  const nctx = { ...ctx, accountRealNames: { act_1: "Loja Um", act_2: "Loja Dois" }, accountNicknames: { act_1: "L1" }, accountFbIds: { act_1: "act_1234567", act_2: "99" }, jobId: "12345678-aaaa-bbbb-cccc-1234567890ab" };
  const go = (o: Partial<BulkConfig>) => expand({ ...base, ...o }, nctx).items;
  it("conta, apelido, conta_id, pixel, orçamento, lote, estrutura, países", () => {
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
  it("lote vira placeholder sem job", () => {
    expect(expand({ ...base, naming: { ...base.naming, campaign: "{lote}" } }, ctx).items[0].name).toBe("lote");
  });
  it("seq_global corre pelo lote inteiro, por nível", () => {
    const items = go({ accounts: [acc("act_1"), acc("act_2")], campaignCount: 2, naming: { campaign: "{seq_global}", adset: "{seq_global}", ad: "{seq_global}" } });
    expect(items.filter((i) => i.level === "campaign").map((i) => i.name)).toEqual(["1", "2", "3", "4"]);
    const ads = items.filter((i) => i.level === "ad").map((i) => Number(i.name));
    expect(ads).toEqual(ads.map((_, i) => i + 1));
  });
  it("data programada, data atual, seqStart e custom", () => {
    const items = go({
      schedule: { start: "2026-12-31T23:30:00-03:00" },
      naming: { campaign: "{data:DD_MM_AA}|{hoje:DD_MM_AA}|{n}|{x:o}", adset: "S", ad: "A", seqStart: "01", custom: { o: "BF" } },
    });
    expect(items[0].name).toBe("31_12_26|22_11_26|01|BF");
  });
  it("schema aceita seqStart e custom e recusa nome inválido", () => {
    const n = { campaign: "a", adset: "b", ad: "c" };
    expect(bulkConfigSchema.shape.naming.safeParse({ ...n, seqStart: "01", custom: { oferta_1: "x" } }).success).toBe(true);
    expect(bulkConfigSchema.shape.naming.safeParse({ ...n, custom: { "Ofer ta": "x" } }).success).toBe(false);
    expect(bulkConfigSchema.shape.naming.safeParse({ ...n, seqStart: "a" }).success).toBe(false);
  });
});
