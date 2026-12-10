// New wizard types: Engagement, App Promotion, Leads with instant form and Sales with catalog
// (schema -> expand -> worker -> payload sent to Meta, including through the simulated Meta)
import { describe, expect, it, vi } from "vitest";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";
import { expand, LEAD_LINK } from "@/lib/bulk/expand";
import { buildItemRows } from "@/lib/bulk/plan";
import { bulkConfigSchema, CATALOG_CREATIVE, type BulkConfig } from "@/lib/bulk/schema";
import { stepIssues, structureSummary } from "@/lib/bulk/wizard";
import type { BulkItem } from "@/lib/db-types";
import { withSimulatedMeta, TEST_TOKEN } from "../worker/simulated-meta";
import { catalogSpec, creativeSpec, processItem } from "../worker/process-item";
import { fakeDb } from "./fake-worker-db";

vi.mock("server-only", () => ({}));
const { listLeadForms } = await import("@/lib/meta/leadgen");

const base: BulkConfig = {
  accounts: [{ adAccountId: "A1", pageId: "111", pixelId: "px1" }],
  objective: "OUTCOME_TRAFFIC",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  creatives: ["M1"],
  campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  texts: { primaryTexts: ["Texto"], headlines: ["Título"], descriptions: ["Desc"], url: "https://loja.test", cta: "SIGN_UP" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "C", adset: "S", ad: "{criativo}" },
  activateOnPublish: false,
};
const ctx = { accountNames: { A1: "Loja" }, accountCurrencies: { A1: "BRL" }, accountTimezones: { A1: "America/Sao_Paulo" }, creativeNames: { M1: "foto" }, now: new Date("2026-12-01T12:00:00Z") };
const APP = { applicationId: "1234567890", storeUrl: "https://play.google.com/store/apps/details?id=com.exemplo" };
const CAT = { id: "555", name: "Loja Catálogo", productSetId: "777", productSetName: "Mais vendidos" };
const parse = (o: Partial<BulkConfig>) => bulkConfigSchema.safeParse({ ...base, ...o });
const msgs = (o: Partial<BulkConfig>) => { const r = parse(o); return r.success ? [] : r.error.issues.map((i) => i.message); };
const plan = (o: Partial<BulkConfig>) => {
  const p = parse(o);
  if (!p.success) throw new Error(p.error.issues.map((i) => i.message).join("; "));
  return expand(p.data, ctx);
};
const lvl = (r: ReturnType<typeof plan>, l: string) => r.items.filter((i) => i.level === l);

describe("schema of the new types", () => {
  it("Engagement and App Promotion are accepted objectives; app requires ID and store", () => {
    expect(parse({ objective: "OUTCOME_ENGAGEMENT", engagementGoal: "THRUPLAY" }).success).toBe(true);
    expect(msgs({ objective: "OUTCOME_APP_PROMOTION" })).toContain("Informe o ID do app e o link da loja");
    expect(msgs({ objective: "OUTCOME_APP_PROMOTION", app: { ...APP, applicationId: "abc" } })).toContain("ID do app inválido (só números)");
    expect(parse({ objective: "OUTCOME_APP_PROMOTION", app: APP }).success).toBe(true);
    expect(parse({ objective: "OUTCOME_ENGAGEMENT", engagementGoal: "IMPRESSIONS" as never }).success).toBe(false);
  });

  it("instant form: form per account and accepted button; no pixel needed", () => {
    const without = { objective: "OUTCOME_LEADS" as const, leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111" }] };
    expect(msgs(without)).toContain("A conta A1 não tem formulário instantâneo selecionado");
    expect(msgs(without).some((m) => m.includes("pixel"))).toBe(false);
    expect(parse({ ...without, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }] }).success).toBe(true);
    expect(msgs({ ...without, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }], texts: { ...base.texts, cta: "SHOP_NOW" } })[0]).toMatch(/botão do anúncio de cadastro/);
    // website Leads still requires a pixel
    expect(msgs({ objective: "OUTCOME_LEADS", accounts: [{ adAccountId: "A1", pageId: "111" }] })).toContain("A conta A1 não tem pixel selecionado");
  });

  it("catalog: no creatives nor pixel needed, Sales only, no existing campaign nor value maximization", () => {
    const cat = { objective: "OUTCOME_SALES" as const, catalog: CAT, creatives: [], accounts: [{ adAccountId: "A1", pageId: "111" }] };
    expect(parse(cat).success).toBe(true);
    expect(msgs({ ...cat, catalog: undefined })).toEqual(expect.arrayContaining(["Selecione ao menos 1 criativo", "A conta A1 não tem pixel selecionado"]));
    expect(msgs({ ...cat, objective: "OUTCOME_TRAFFIC" })).toContain("Catálogo só funciona com o objetivo Vendas");
    expect(msgs({ ...cat, performanceGoal: "VALUE" })).toContain("Catálogo usa a meta \"Maximizar conversões\"");
    expect(msgs({ ...cat, catalog: { ...CAT, productSetId: "" } })).toContain("Escolha o conjunto de produtos");
    expect(msgs({ ...cat, existingCampaign: { id: "12345", name: "x", budgetMode: "CBO" } })).toContain("Catálogo não funciona com campanha existente");
  });
});

describe("expand: payloads of the new types", () => {
  it("Engagement: POST_ENGAGEMENT on ON_POST (default) and THRUPLAY on ON_VIDEO, without promoted object", () => {
    const s = lvl(plan({ objective: "OUTCOME_ENGAGEMENT" }), "adset")[0].payload;
    expect(s).toMatchObject({ optimization_goal: "POST_ENGAGEMENT", destination_type: "ON_POST", billing_event: "IMPRESSIONS" });
    expect(s).not.toHaveProperty("promoted_object");
    expect(lvl(plan({ objective: "OUTCOME_ENGAGEMENT", engagementGoal: "THRUPLAY" }), "adset")[0].payload).toMatchObject({ optimization_goal: "THRUPLAY", destination_type: "ON_VIDEO" });
  });

  it("App: APP_INSTALLS with application_id and object_store_url; the ad points to the store", () => {
    const r = plan({ objective: "OUTCOME_APP_PROMOTION", app: APP });
    expect(lvl(r, "campaign")[0].payload.objective).toBe("OUTCOME_APP_PROMOTION");
    expect(lvl(r, "adset")[0].payload).toMatchObject({ optimization_goal: "APP_INSTALLS", promoted_object: { application_id: APP.applicationId, object_store_url: APP.storeUrl } });
    expect(lvl(r, "ad")[0].payload).toMatchObject({ app: APP, url: APP.storeUrl, creativeId: "M1" });
  });

  it("form: LEAD_GENERATION, ON_AD, promoted page_id and the account form on the ad", () => {
    const r = plan({ objective: "OUTCOME_LEADS", leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111", pixelId: "px1", leadFormId: "999" }] });
    const s = lvl(r, "adset")[0].payload;
    expect(s).toMatchObject({ optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD", promoted_object: { page_id: "111" } });
    expect(s).not.toHaveProperty("attribution_spec");
    expect(lvl(r, "ad")[0].payload).toMatchObject({ leadFormId: "999", url: LEAD_LINK });
  });

  it("catalog: catalog on the campaign, product set on the ad set and on the ad, without media; one ad per ad set", () => {
    const r = plan({ objective: "OUTCOME_SALES", catalog: CAT, creatives: [], urlTags: "c={{catalogo_nome}}&s={{conjunto_de_produtos}}" });
    expect(r.totals).toMatchObject({ campaigns: 1, adsets: 1, ads: 1 });
    expect(lvl(r, "campaign")[0].payload).toMatchObject({ objective: "OUTCOME_SALES", promoted_object: { product_catalog_id: "555" } });
    expect(lvl(r, "adset")[0].payload).toMatchObject({ optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { product_set_id: "777", custom_event_type: "PURCHASE" } });
    const ad = lvl(r, "ad")[0];
    expect(ad.payload).toMatchObject({ catalog: { productSetId: "777" }, url: "https://loja.test", urlTags: "c=Loja%20Cat%C3%A1logo&s=Mais%20vendidos" });
    expect(ad.payload).not.toHaveProperty("creativeId");
    expect(ad.creativeId).toBeUndefined();
    expect(ad.name).toBe("Mais vendidos"); // {criativo} = product set name
  });

  it("text variations: warns that only the first is sent in single-text types", () => {
    const texts = { ...base.texts, primaryTexts: ["a", "b"] };
    expect(plan({ objective: "OUTCOME_APP_PROMOTION", app: APP, texts }).warnings).toContain("Variações de texto: neste tipo de anúncio só a primeira opção de cada campo é enviada.");
    expect(plan({ texts }).warnings).toEqual([]);
  });
});

describe("wizard: pending issues of the new types", () => {
  const c = { ...base, accounts: [{ adAccountId: "A1", pageId: "111" }] };
  it("Campaign step requires app and catalog", () => {
    expect(stepIssues(1, { ...c, objective: "OUTCOME_APP_PROMOTION", app: { applicationId: "12", storeUrl: "" } })).toContain("Informe o ID do app (só números) e o link da loja.");
    expect(stepIssues(1, { ...c, objective: "OUTCOME_APP_PROMOTION", app: APP })).toEqual([]);
    expect(stepIssues(1, { ...c, objective: "OUTCOME_SALES", catalog: { ...CAT, id: "" } })).toContain("Escolha o catálogo e o conjunto de produtos.");
  });
  it("Ad Sets step does not ask for a pixel with catalog or form", () => {
    expect(stepIssues(2, { ...c, objective: "OUTCOME_SALES" })).toContain("Selecione o pixel de todas as contas.");
    expect(stepIssues(2, { ...c, objective: "OUTCOME_SALES", catalog: CAT })).not.toContain("Selecione o pixel de todas as contas.");
    expect(stepIssues(2, { ...c, objective: "OUTCOME_LEADS", leadForm: true })).not.toContain("Selecione o pixel de todas as contas.");
  });
  it("Ads step: form and app need no URL; form requires a choice and an accepted button", () => {
    const without = { ...c, texts: { ...base.texts, url: "" } };
    expect(stepIssues(3, { ...without, objective: "OUTCOME_APP_PROMOTION", app: APP })).toEqual([]);
    expect(stepIssues(3, { ...without, objective: "OUTCOME_LEADS", leadForm: true })).toEqual(["Selecione o formulário instantâneo de todas as contas"]);
    expect(stepIssues(3, { ...without, objective: "OUTCOME_LEADS", leadForm: true, texts: { ...without.texts, cta: "SHOP_NOW" }, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "9" }] })).toEqual(["Escolha um botão aceito no formulário instantâneo"]);
    expect(stepIssues(3, { ...without, objective: "OUTCOME_LEADS" })).toContain("URL de Destino obrigatória");
  });
  it("catalog without creatives still has a structure", () => {
    expect(structureSummary({ ...c, creatives: [], catalog: CAT })).toMatchObject({ campaigns: 1, adsets: 1, ads: 1 });
  });
});

// ---- worker ----
type Call = { method: string; path: string; params: Record<string, unknown> };
function worker(cfg: Partial<BulkConfig>, token = "tok1") {
  const now = () => new Date("2026-12-01T12:00:00Z");
  const { db, s } = fakeDb(now);
  s.conns.push({ id: "c1", name: "Perfil", token_enc: encrypt(token), status: "ok", last_error: null });
  s.accounts.push({ id: "A1", fb_account_id: "act_1", connection_id: "c1" });
  s.jobs.push({ id: "J1", name: "Lote", config: {}, status: "queued", total: 0, done: 0, failed: 0, created_by: "U1", created_at: "2026-12-01T11:00:00Z" });
  s.media.push({ id: "M1", kind: "image", storage_path: "m/1.jpg" });
  const rows = buildItemRows("J1", plan(cfg).items);
  s.items.push(...([...rows.campaign, ...rows.adset, ...rows.ad].map((r) => ({ ...r, status: "pending", fb_id: null, error: null, attempts: 0, next_attempt_at: null, started_at: null, claim_token: null, error_kind: null, needs_check: false })) as BulkItem[]));
  const calls: Call[] = [];
  let n = 0;
  const real = async (_t: string, path: string, o: { method?: string; params?: Record<string, unknown> } = {}) => {
    calls.push({ method: o.method ?? "GET", path, params: o.params ?? {} });
    if (o.method !== "POST") return { data: [] };
    return path.endsWith("/adimages") ? { images: { x: { hash: "h1" } } } : { id: `fb${++n}` };
  };
  const graph = withSimulatedMeta(real as never, 0);
  const run = async () => { for (let i = 0; i < 20; i++) { const it = await db.claimNext([]); if (!it) return; await processItem(it, { graph, db, now }); } };
  return { s, calls, run, post: (p: string) => calls.find((c) => c.method === "POST" && c.path === p)?.params };
}

describe("worker: what is sent to Meta", () => {
  it("catalog: campaign with catalog and template creative with the product set, without uploading media", async () => {
    const w = worker({ objective: "OUTCOME_SALES", catalog: CAT, creatives: [], accounts: [{ adAccountId: "A1", pageId: "111" }] });
    await w.run();
    expect(w.calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["act_1/campaigns", "act_1/adsets", "act_1/adcreatives", "act_1/ads"]);
    expect(w.post("act_1/campaigns")).toMatchObject({ promoted_object: { product_catalog_id: "555" } });
    expect(w.post("act_1/adcreatives")).toMatchObject({
      product_set_id: "777",
      object_story_spec: { page_id: "111", template_data: { link: "https://loja.test", message: "Texto", name: "Título", description: "Desc", call_to_action: { type: "SIGN_UP" } } },
    });
    expect(w.s.jobs[0].status).toBe("done");
  });

  it("form: link_data with https://fb.me/ and lead_gen_form_id on the button", async () => {
    const w = worker({ objective: "OUTCOME_LEADS", leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }] });
    await w.run();
    expect(w.post("act_1/adsets")).toMatchObject({ optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD", promoted_object: { page_id: "111" } });
    expect(w.post("act_1/adcreatives")).toMatchObject({ object_story_spec: { link_data: { image_hash: "h1", link: "https://fb.me/", call_to_action: { type: "SIGN_UP", value: { lead_gen_form_id: "999" } } } } });
    expect(w.s.jobs[0].status).toBe("done");
  });

  it("app: INSTALL_MOBILE_APP button with the app and the store", async () => {
    const w = worker({ objective: "OUTCOME_APP_PROMOTION", app: APP, urlTags: "utm=1" });
    await w.run();
    const cr = w.post("act_1/adcreatives")!;
    expect(cr).toMatchObject({ object_story_spec: { link_data: { link: APP.storeUrl, call_to_action: { type: "INSTALL_MOBILE_APP", value: { application: APP.applicationId, link: APP.storeUrl } } } } });
    expect(cr).not.toHaveProperty("url_tags");
    expect(w.post("act_1/adsets")).toMatchObject({ optimization_goal: "APP_INSTALLS", promoted_object: { application_id: APP.applicationId, object_store_url: APP.storeUrl } });
  });

  it("Engagement: ad set with ON_POST destination and a regular link creative", async () => {
    const w = worker({ objective: "OUTCOME_ENGAGEMENT" });
    await w.run();
    expect(w.post("act_1/adsets")).toMatchObject({ optimization_goal: "POST_ENGAGEMENT", destination_type: "ON_POST" });
    expect(w.post("act_1/adcreatives")).toMatchObject({ object_story_spec: { link_data: { link: "https://loja.test", call_to_action: { type: "SIGN_UP", value: { link: "https://loja.test" } } } } });
  });

  it("simulated Meta (test token) completes the four types without calling the real Meta", async () => {
    for (const cfg of [
      { objective: "OUTCOME_SALES" as const, catalog: CAT, creatives: [], accounts: [{ adAccountId: "A1", pageId: "111" }] },
      { objective: "OUTCOME_LEADS" as const, leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }] },
      { objective: "OUTCOME_APP_PROMOTION" as const, app: APP },
      { objective: "OUTCOME_ENGAGEMENT" as const, engagementGoal: "THRUPLAY" as const },
    ]) {
      const w = worker(cfg, TEST_TOKEN);
      await w.run();
      expect(w.calls).toEqual([]);
      expect(w.s.jobs[0]).toMatchObject({ status: "done", failed: 0 });
    }
  });

  it("form video carries the link in value; variations become a single text", () => {
    const p = { creativeId: "M1", pageId: "111", url: LEAD_LINK, leadFormId: "9", texts: { primaryTexts: ["a", "b"], headlines: ["h"], descriptions: [], cta: "SIGN_UP" } };
    const spec = creativeSpec(p, { video_id: "v1", picture: "https://x.test/p.jpg" }) as Record<string, unknown>;
    expect(spec).not.toHaveProperty("asset_feed_spec");
    expect(spec.object_story_spec).toMatchObject({ video_data: { video_id: "v1", message: "a", call_to_action: { type: "SIGN_UP", value: { lead_gen_form_id: "9", link: LEAD_LINK } } } });
    expect(catalogSpec({ ...p, catalog: { productSetId: "7" }, url: "https://l.test" }).object_story_spec.template_data.message).toBe("a");
    expect(CATALOG_CREATIVE).toBe("catalogo");
  });
});

describe("page instant forms", () => {
  it("uses the page token, lists only active ones and falls back to id,name if Meta rejects status", async () => {
    const calls: { token: string; path: string; fields?: unknown }[] = [];
    let reject = true;
    const g = (async (token: string, path: string, o?: { params?: Record<string, unknown> }) => {
      calls.push({ token, path, fields: o?.params?.fields });
      if (path === "111") return { access_token: "PAGE_TOKEN" };
      if (o?.params?.fields === "id,name,status" && reject) { reject = false; throw new MetaError("x", 100, "invalid", "campo"); }
      return { data: [{ id: "1", name: "Ativo", status: "ACTIVE" }, { id: "2", name: "Velho", status: "ARCHIVED" }, { id: "3", name: "Sem status" }] };
    }) as never;
    expect(await listLeadForms("USER", undefined, "111", g)).toEqual([{ id: "1", name: "Ativo", status: "ACTIVE" }, { id: "3", name: "Sem status" }]);
    expect(calls.map((c) => [c.token, c.path, c.fields])).toEqual([["USER", "111", "access_token"], ["PAGE_TOKEN", "111/leadgen_forms", "id,name,status"], ["PAGE_TOKEN", "111/leadgen_forms", "id,name"]]);
  });
  it("without a page token (profile without a role on the page) gives a permission error", async () => {
    const g = (async () => ({})) as never;
    await expect(listLeadForms("USER", undefined, "111", g)).rejects.toMatchObject({ kind: "permission" });
  });
});
