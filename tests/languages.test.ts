import { describe, expect, it, vi } from "vitest";
import { expand } from "@/lib/bulk/expand";
import {
  buildMultilingualAssetFeedSpec,
  languagesConfigSchema,
  localeLabel,
  META_LOCALES,
} from "@/lib/bulk/languages";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import { stepIssues } from "@/lib/bulk/wizard";
import { encrypt } from "@/lib/crypto";
import { processItem } from "../worker/process-item";
import { creativeSpec } from "../worker/process-item";
import { fakeDb, mkItem } from "./fake-worker-db";

vi.mock("server-only", () => ({}));

const acc = (id: string, extra: object = {}) => ({ adAccountId: id, pageId: "p1", pixelId: "px" + id, ...extra });
const base: BulkConfig = {
  accounts: [acc("act_1")],
  objective: "OUTCOME_TRAFFIC",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  creatives: ["a"],
  campaignCount: 1,
  campaignsPerCreative: 1,
  adSetsPerCampaign: 1,
  adsPerCreative: 1,
  texts: {
    primaryTexts: ["Oferta especial no Brasil"],
    headlines: ["Compre hoje"],
    descriptions: ["Frete grátis"],
    url: "https://loja.test/br",
    displayLink: "loja.test",
    cta: "SHOP_NOW",
  },
  targeting: { geo_locations: { countries: ["BR", "US"] } },
  naming: { campaign: "Camp {conta}", adset: "CJ {conjunto_n}", ad: "Ad {anuncio_n}" },
  activateOnPublish: false,
};

const ctx = {
  accountNames: { act_1: "Loja 1" },
  accountCurrencies: { act_1: "BRL" },
  accountTimezones: { act_1: "America/Sao_Paulo" },
  creativeNames: { a: "Criativo A" },
  now: new Date("2026-11-22T12:00:00Z"),
};

describe("languages: locale catalog and Zod schema", () => {
  it("contains the expected official Meta locales", () => {
    const codes = META_LOCALES.map((l) => l.code);
    expect(codes).toEqual(expect.arrayContaining(["pt_BR", "en_US", "es_LA", "es_ES", "fr_FR", "de_DE", "it_IT"]));
    expect(localeLabel("pt_BR")).toBe("Português (Brasil)");
    expect(localeLabel("desconhecido")).toBe("desconhecido");
  });

  it("validates enabled languages: requires a translation, forbids duplicates and a language equal to the default", () => {
    expect(languagesConfigSchema.safeParse({ enabled: false, defaultLocale: "pt_BR", translations: [] }).success).toBe(true);
    expect(languagesConfigSchema.safeParse({ enabled: true, defaultLocale: "pt_BR", translations: [] }).success).toBe(false);
    expect(
      languagesConfigSchema.safeParse({
        enabled: true,
        defaultLocale: "pt_BR",
        translations: [{ locale: "pt_BR", primaryText: "Oi", headline: "Olá" }],
      }).success,
    ).toBe(false);
    expect(
      languagesConfigSchema.safeParse({
        enabled: true,
        defaultLocale: "pt_BR",
        translations: [
          { locale: "en_US", primaryText: "Hi", headline: "Buy now" },
          { locale: "en_US", primaryText: "Hello", headline: "Shop" },
        ],
      }).success,
    ).toBe(false);
    const ok = languagesConfigSchema.safeParse({
      enabled: true,
      defaultLocale: "pt_BR",
      translations: [
        { locale: "en_US", primaryText: "Special offer", headline: "Buy today", description: "Free shipping", url: "loja.test/en" },
        { locale: "es_LA", primaryText: "Oferta especial", headline: "Compra hoy", url: "" },
      ],
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.translations[0].url).toBe("https://loja.test/en");
    }
  });

  it("bulkConfigSchema and stepIssues require default primary text and headline when Languages is on", () => {
    const noText: BulkConfig = {
      ...base,
      texts: { ...base.texts, primaryTexts: [], headlines: [] },
      languages: {
        enabled: true,
        defaultLocale: "pt_BR",
        translations: [{ locale: "en_US", primaryText: "Offer", headline: "Buy" }],
      },
    };
    expect(bulkConfigSchema.safeParse(noText).success).toBe(false);
    expect(stepIssues(3, noText)).toEqual(
      expect.arrayContaining([
        "Idiomas: preencha o texto principal do idioma padrão.",
        "Idiomas: preencha o título do idioma padrão.",
      ]),
    );
  });
});

describe("buildMultilingualAssetFeedSpec and expand", () => {
  it("builds the official asset_feed_spec with ad_formats, optimization_type LANGUAGE and asset_customization_rules", () => {
    const spec = buildMultilingualAssetFeedSpec({
      media: { kind: "image", hash: "hash_img_1" },
      defaultLocale: "pt_BR",
      defaultTexts: base.texts,
      translations: [
        { locale: "en_US", primaryText: "Special offer", headline: "Buy today", description: "Free shipping", url: "https://loja.test/en" },
        { locale: "es_LA", primaryText: "Oferta especial", headline: "Compra hoy" },
      ],
    });

    expect(spec.ad_formats).toEqual(["SINGLE_IMAGE"]);
    expect(spec.optimization_type).toBe("LANGUAGE");
    expect(spec.images).toEqual([{ hash: "hash_img_1" }]);
    expect(spec.call_to_action_types).toEqual(["SHOP_NOW"]);

    expect(spec.bodies).toEqual([
      { text: "Oferta especial no Brasil", adlabels: [{ name: "lang_pt_BR_body" }] },
      { text: "Special offer", adlabels: [{ name: "lang_en_US_body" }] },
      { text: "Oferta especial", adlabels: [{ name: "lang_es_LA_body" }] },
    ]);
    expect(spec.titles).toEqual([
      { text: "Compre hoje", adlabels: [{ name: "lang_pt_BR_title" }] },
      { text: "Buy today", adlabels: [{ name: "lang_en_US_title" }] },
      { text: "Compra hoy", adlabels: [{ name: "lang_es_LA_title" }] },
    ]);
    expect(spec.descriptions).toEqual([
      { text: "Frete grátis", adlabels: [{ name: "lang_pt_BR_desc" }] },
      { text: "Free shipping", adlabels: [{ name: "lang_en_US_desc" }] },
    ]);
    // es_LA has no URL of its own: reuses the default URL label
    expect(spec.link_urls).toEqual([
      { website_url: "https://loja.test/br", display_url: "loja.test", adlabels: [{ name: "lang_pt_BR_url" }] },
      { website_url: "https://loja.test/en", display_url: "loja.test", adlabels: [{ name: "lang_en_US_url" }] },
    ]);

    expect(spec.asset_customization_rules).toEqual([
      {
        customization_spec: { locales: ["pt_BR"] },
        is_default: true,
        body_label: { name: "lang_pt_BR_body" },
        title_label: { name: "lang_pt_BR_title" },
        description_label: { name: "lang_pt_BR_desc" },
        link_url_label: { name: "lang_pt_BR_url" },
      },
      {
        customization_spec: { locales: ["en_US"] },
        is_default: false,
        body_label: { name: "lang_en_US_body" },
        title_label: { name: "lang_en_US_title" },
        description_label: { name: "lang_en_US_desc" },
        link_url_label: { name: "lang_en_US_url" },
      },
      {
        customization_spec: { locales: ["es_LA"] },
        is_default: false,
        body_label: { name: "lang_es_LA_body" },
        title_label: { name: "lang_es_LA_title" },
        link_url_label: { name: "lang_pt_BR_url" },
      },
    ]);
  });

  it("supports video with SINGLE_VIDEO and thumbnail_url", () => {
    const spec = buildMultilingualAssetFeedSpec({
      media: { kind: "video", videoId: "vid_99", thumbnailUrl: "https://thumb.test/v.jpg" },
      defaultLocale: "pt_BR",
      defaultTexts: { ...base.texts, descriptions: [] },
      translations: [{ locale: "fr_FR", primaryText: "Offre", headline: "Acheter" }],
    });
    expect(spec.ad_formats).toEqual(["SINGLE_VIDEO"]);
    expect(spec.videos).toEqual([{ video_id: "vid_99", thumbnail_url: "https://thumb.test/v.jpg" }]);
    expect(spec.descriptions).toBeUndefined();
  });

  it("video with a library thumbnail goes with thumbnail_hash instead of thumbnail_url", () => {
    const spec = buildMultilingualAssetFeedSpec({
      media: { kind: "video", videoId: "vid_99", thumbnailHash: "hcapa" },
      defaultLocale: "pt_BR",
      defaultTexts: base.texts,
      translations: [{ locale: "fr_FR", primaryText: "Offre", headline: "Acheter" }],
    });
    expect(spec.videos).toEqual([{ video_id: "vid_99", thumbnail_hash: "hcapa" }]);
  });

  it("expand includes languages in the payload when enabled and omits it when disabled or single-text", () => {
    const languages = {
      enabled: true,
      defaultLocale: "pt_BR" as const,
      translations: [{ locale: "en_US" as const, primaryText: "Offer", headline: "Buy" }],
    };
    const rOn = expand({ ...base, languages }, ctx);
    const adOn = rOn.items.find((i) => i.level === "ad")!;
    expect(adOn.payload.status).toBe("PAUSED");
    expect(adOn.payload.languages).toEqual(languages);

    const rOff = expand({ ...base, languages: { ...languages, enabled: false } }, ctx);
    expect(rOff.items.find((i) => i.level === "ad")!.payload).not.toHaveProperty("languages");

    const rLead = expand({ ...base, objective: "OUTCOME_LEADS", leadForm: true, accounts: [acc("act_1", { leadFormId: "12345" })], languages }, ctx);
    expect(rLead.items.find((i) => i.level === "ad")!.payload).not.toHaveProperty("languages");
    expect(rLead.warnings).toContain("Idiomas: neste tipo de anúncio apenas o idioma padrão é enviado.");
  });
});

describe("worker: multilingual creativeSpec and processItem", () => {
  it("creativeSpec uses buildMultilingualAssetFeedSpec when languages is enabled", () => {
    const res = creativeSpec(
      {
        creativeId: "M1",
        pageId: "PG1",
        url: "https://loja.test/br",
        urlTags: "utm_source=fb",
        texts: base.texts,
        languages: {
          enabled: true,
          defaultLocale: "pt_BR",
          translations: [{ locale: "de_DE", primaryText: "Angebot", headline: "Jetzt kaufen" }],
        },
      },
      { hash: "h_1" },
    );

    expect(res).toMatchObject({
      url_tags: "utm_source=fb",
      object_story_spec: { page_id: "PG1" },
      asset_feed_spec: {
        ad_formats: ["SINGLE_IMAGE"],
        optimization_type: "LANGUAGE",
        asset_customization_rules: expect.arrayContaining([
          expect.objectContaining({ customization_spec: { locales: ["pt_BR"] }, is_default: true }),
          expect.objectContaining({ customization_spec: { locales: ["de_DE"] }, is_default: false }),
        ]),
      },
    });
  });

  it("processItem publishes a multilingual ad on Meta always as PAUSED by default", async () => {
    const { db, s } = fakeDb(() => new Date("2026-11-22T12:00:00Z"));
    s.conns.push({ id: "c1", name: "Perfil", token_enc: encrypt("tok"), status: "ok", last_error: null });
    s.accounts.push({ id: "A1", fb_account_id: "act_1", connection_id: "c1" });
    s.jobs.push({ id: "J1", name: "Lote", config: {}, status: "queued", total: 0, done: 0, failed: 0, created_by: "U1", created_at: "2026-11-22T11:00:00Z" });
    s.media.push({ id: "M1", kind: "image", storage_path: "m/1.jpg" });
    s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h_ok", fb_video_id: null });

    const calls: { method: string; path: string; params: Record<string, unknown> }[] = [];
    let seq = 0;
    const graph = async (_tk: string, path: string, opts: { method?: string; params?: Record<string, unknown> } = {}) => {
      const method = opts.method ?? "GET";
      calls.push({ method, path, params: opts.params ?? {} });
      return method === "GET" ? { data: [] } : { id: `fb_${++seq}` };
    };

    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { name: "C", objective: "OUTCOME_TRAFFIC", status: "PAUSED", special_ad_categories: [] } });
    const a = mkItem({ job_id: "J1", ad_account_id: "A1", level: "adset", parent_id: c.id, payload: { name: "S", status: "PAUSED", targeting: { geo_locations: { countries: ["BR"] } }, billing_event: "IMPRESSIONS", optimization_goal: "LINK_CLICKS" } });
    const d = mkItem({
      job_id: "J1",
      ad_account_id: "A1",
      level: "ad",
      parent_id: a.id,
      payload: {
        name: "Ad Multi",
        status: "PAUSED",
        creativeId: "M1",
        pageId: "PG1",
        url: "https://loja.test/br",
        texts: base.texts,
        languages: {
          enabled: true,
          defaultLocale: "pt_BR",
          translations: [{ locale: "en_US", primaryText: "EN Offer", headline: "Buy" }],
        },
      },
    });
    s.items.push(c, a, d);

    for (let i = 0; i < 10; i++) {
      const it = await db.claimNext([]);
      if (!it) break;
      await processItem(it, { graph: graph as never, db, now: () => new Date("2026-11-22T12:00:00Z") });
    }

    const crCall = calls.find((x) => x.method === "POST" && x.path === "act_1/adcreatives")!;
    expect((crCall.params.asset_feed_spec as { optimization_type: string }).optimization_type).toBe("LANGUAGE");
    const adCall = calls.find((x) => x.method === "POST" && x.path === "act_1/ads")!;
    expect(adCall.params.status).toBe("PAUSED");
  });
});
