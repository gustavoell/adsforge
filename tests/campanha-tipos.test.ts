// Tipos novos do assistente: Engajamento, Promoção de App, Leads com formulário instantâneo e Vendas com catálogo
// (schema -> expand -> worker -> payload enviado à Meta, inclusive pela Meta simulada)
import { describe, expect, it, vi } from "vitest";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";
import { expand, LEAD_LINK } from "@/lib/bulk/expand";
import { buildItemRows } from "@/lib/bulk/plan";
import { bulkConfigSchema, CATALOGO, type BulkConfig } from "@/lib/bulk/schema";
import { stepIssues, structureSummary } from "@/lib/bulk/wizard";
import type { BulkItem } from "@/lib/db-types";
import { comMetaSimulada, TOKEN_TESTE } from "../worker/meta-simulada";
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

describe("schema dos tipos novos", () => {
  it("Engajamento e Promoção de App são objetivos aceitos; app exige ID e loja", () => {
    expect(parse({ objective: "OUTCOME_ENGAGEMENT", engagementGoal: "THRUPLAY" }).success).toBe(true);
    expect(msgs({ objective: "OUTCOME_APP_PROMOTION" })).toContain("Informe o ID do app e o link da loja");
    expect(msgs({ objective: "OUTCOME_APP_PROMOTION", app: { ...APP, applicationId: "abc" } })).toContain("ID do app inválido (só números)");
    expect(parse({ objective: "OUTCOME_APP_PROMOTION", app: APP }).success).toBe(true);
    expect(parse({ objective: "OUTCOME_ENGAGEMENT", engagementGoal: "IMPRESSIONS" as never }).success).toBe(false);
  });

  it("formulário instantâneo: formulário por conta e botão aceito; dispensa o pixel", () => {
    const sem = { objective: "OUTCOME_LEADS" as const, leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111" }] };
    expect(msgs(sem)).toContain("A conta A1 não tem formulário instantâneo selecionado");
    expect(msgs(sem).some((m) => m.includes("pixel"))).toBe(false);
    expect(parse({ ...sem, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }] }).success).toBe(true);
    expect(msgs({ ...sem, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }], texts: { ...base.texts, cta: "SHOP_NOW" } })[0]).toMatch(/botão do anúncio de cadastro/);
    // Leads no site continua exigindo pixel
    expect(msgs({ objective: "OUTCOME_LEADS", accounts: [{ adAccountId: "A1", pageId: "111" }] })).toContain("A conta A1 não tem pixel selecionado");
  });

  it("catálogo: dispensa criativos e pixel, só em Vendas, sem campanha existente nem maximizar valor", () => {
    const cat = { objective: "OUTCOME_SALES" as const, catalog: CAT, creatives: [], accounts: [{ adAccountId: "A1", pageId: "111" }] };
    expect(parse(cat).success).toBe(true);
    expect(msgs({ ...cat, catalog: undefined })).toEqual(expect.arrayContaining(["Selecione ao menos 1 criativo", "A conta A1 não tem pixel selecionado"]));
    expect(msgs({ ...cat, objective: "OUTCOME_TRAFFIC" })).toContain("Catálogo só funciona com o objetivo Vendas");
    expect(msgs({ ...cat, performanceGoal: "VALUE" })).toContain("Catálogo usa a meta \"Maximizar conversões\"");
    expect(msgs({ ...cat, catalog: { ...CAT, productSetId: "" } })).toContain("Escolha o conjunto de produtos");
    expect(msgs({ ...cat, existingCampaign: { id: "12345", name: "x", budgetMode: "CBO" } })).toContain("Catálogo não funciona com campanha existente");
  });
});

describe("expand: payloads dos tipos novos", () => {
  it("Engajamento: POST_ENGAGEMENT em ON_POST (padrão) e THRUPLAY em ON_VIDEO, sem objeto promovido", () => {
    const s = lvl(plan({ objective: "OUTCOME_ENGAGEMENT" }), "adset")[0].payload;
    expect(s).toMatchObject({ optimization_goal: "POST_ENGAGEMENT", destination_type: "ON_POST", billing_event: "IMPRESSIONS" });
    expect(s).not.toHaveProperty("promoted_object");
    expect(lvl(plan({ objective: "OUTCOME_ENGAGEMENT", engagementGoal: "THRUPLAY" }), "adset")[0].payload).toMatchObject({ optimization_goal: "THRUPLAY", destination_type: "ON_VIDEO" });
  });

  it("App: APP_INSTALLS com application_id e object_store_url; o anúncio vai para a loja", () => {
    const r = plan({ objective: "OUTCOME_APP_PROMOTION", app: APP });
    expect(lvl(r, "campaign")[0].payload.objective).toBe("OUTCOME_APP_PROMOTION");
    expect(lvl(r, "adset")[0].payload).toMatchObject({ optimization_goal: "APP_INSTALLS", promoted_object: { application_id: APP.applicationId, object_store_url: APP.storeUrl } });
    expect(lvl(r, "ad")[0].payload).toMatchObject({ app: APP, url: APP.storeUrl, creativeId: "M1" });
  });

  it("formulário: LEAD_GENERATION, ON_AD, page_id promovido e o formulário da conta no anúncio", () => {
    const r = plan({ objective: "OUTCOME_LEADS", leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111", pixelId: "px1", leadFormId: "999" }] });
    const s = lvl(r, "adset")[0].payload;
    expect(s).toMatchObject({ optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD", promoted_object: { page_id: "111" } });
    expect(s).not.toHaveProperty("attribution_spec");
    expect(lvl(r, "ad")[0].payload).toMatchObject({ leadFormId: "999", url: LEAD_LINK });
  });

  it("catálogo: catálogo na campanha, conjunto de produtos no conjunto e no anúncio, sem mídia; um anúncio por conjunto", () => {
    const r = plan({ objective: "OUTCOME_SALES", catalog: CAT, creatives: [], urlTags: "c={{catalogo_nome}}&s={{conjunto_de_produtos}}" });
    expect(r.totals).toMatchObject({ campaigns: 1, adsets: 1, ads: 1 });
    expect(lvl(r, "campaign")[0].payload).toMatchObject({ objective: "OUTCOME_SALES", promoted_object: { product_catalog_id: "555" } });
    expect(lvl(r, "adset")[0].payload).toMatchObject({ optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { product_set_id: "777", custom_event_type: "PURCHASE" } });
    const ad = lvl(r, "ad")[0];
    expect(ad.payload).toMatchObject({ catalog: { productSetId: "777" }, url: "https://loja.test", urlTags: "c=Loja%20Cat%C3%A1logo&s=Mais%20vendidos" });
    expect(ad.payload).not.toHaveProperty("creativeId");
    expect(ad.creativeId).toBeUndefined();
    expect(ad.name).toBe("Mais vendidos"); // {criativo} = nome do conjunto de produtos
  });

  it("variações de texto: avisa que só a primeira vai nos tipos de texto único", () => {
    const texts = { ...base.texts, primaryTexts: ["a", "b"] };
    expect(plan({ objective: "OUTCOME_APP_PROMOTION", app: APP, texts }).warnings).toContain("Variações de texto: neste tipo de anúncio só a primeira opção de cada campo é enviada.");
    expect(plan({ texts }).warnings).toEqual([]);
  });
});

describe("assistente: pendências dos tipos novos", () => {
  const c = { ...base, accounts: [{ adAccountId: "A1", pageId: "111" }] };
  it("passo Campanha cobra app e catálogo", () => {
    expect(stepIssues(1, { ...c, objective: "OUTCOME_APP_PROMOTION", app: { applicationId: "12", storeUrl: "" } })).toContain("Informe o ID do app (só números) e o link da loja.");
    expect(stepIssues(1, { ...c, objective: "OUTCOME_APP_PROMOTION", app: APP })).toEqual([]);
    expect(stepIssues(1, { ...c, objective: "OUTCOME_SALES", catalog: { ...CAT, id: "" } })).toContain("Escolha o catálogo e o conjunto de produtos.");
  });
  it("passo Conjuntos não pede pixel no catálogo nem no formulário", () => {
    expect(stepIssues(2, { ...c, objective: "OUTCOME_SALES" })).toContain("Selecione o pixel de todas as contas.");
    expect(stepIssues(2, { ...c, objective: "OUTCOME_SALES", catalog: CAT })).not.toContain("Selecione o pixel de todas as contas.");
    expect(stepIssues(2, { ...c, objective: "OUTCOME_LEADS", leadForm: true })).not.toContain("Selecione o pixel de todas as contas.");
  });
  it("passo Anúncios: formulário e app dispensam a URL; formulário exige escolha e botão aceito", () => {
    const sem = { ...c, texts: { ...base.texts, url: "" } };
    expect(stepIssues(3, { ...sem, objective: "OUTCOME_APP_PROMOTION", app: APP })).toEqual([]);
    expect(stepIssues(3, { ...sem, objective: "OUTCOME_LEADS", leadForm: true })).toEqual(["Selecione o formulário instantâneo de todas as contas"]);
    expect(stepIssues(3, { ...sem, objective: "OUTCOME_LEADS", leadForm: true, texts: { ...sem.texts, cta: "SHOP_NOW" }, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "9" }] })).toEqual(["Escolha um botão aceito no formulário instantâneo"]);
    expect(stepIssues(3, { ...sem, objective: "OUTCOME_LEADS" })).toContain("URL de Destino obrigatória");
  });
  it("catálogo sem criativos ainda tem estrutura", () => {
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
  const graph = comMetaSimulada(real as never, 0);
  const run = async () => { for (let i = 0; i < 20; i++) { const it = await db.claimNext([]); if (!it) return; await processItem(it, { graph, db, now }); } };
  return { s, calls, run, post: (p: string) => calls.find((c) => c.method === "POST" && c.path === p)?.params };
}

describe("worker: o que vai para a Meta", () => {
  it("catálogo: campanha com catálogo e criativo de template com o conjunto de produtos, sem enviar mídia", async () => {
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

  it("formulário: link_data com https://fb.me/ e lead_gen_form_id no botão", async () => {
    const w = worker({ objective: "OUTCOME_LEADS", leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }] });
    await w.run();
    expect(w.post("act_1/adsets")).toMatchObject({ optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD", promoted_object: { page_id: "111" } });
    expect(w.post("act_1/adcreatives")).toMatchObject({ object_story_spec: { link_data: { image_hash: "h1", link: "https://fb.me/", call_to_action: { type: "SIGN_UP", value: { lead_gen_form_id: "999" } } } } });
    expect(w.s.jobs[0].status).toBe("done");
  });

  it("app: botão INSTALL_MOBILE_APP com o app e a loja", async () => {
    const w = worker({ objective: "OUTCOME_APP_PROMOTION", app: APP, urlTags: "utm=1" });
    await w.run();
    const cr = w.post("act_1/adcreatives")!;
    expect(cr).toMatchObject({ object_story_spec: { link_data: { link: APP.storeUrl, call_to_action: { type: "INSTALL_MOBILE_APP", value: { application: APP.applicationId, link: APP.storeUrl } } } } });
    expect(cr).not.toHaveProperty("url_tags");
    expect(w.post("act_1/adsets")).toMatchObject({ optimization_goal: "APP_INSTALLS", promoted_object: { application_id: APP.applicationId, object_store_url: APP.storeUrl } });
  });

  it("Engajamento: conjunto com destino ON_POST e criativo de link comum", async () => {
    const w = worker({ objective: "OUTCOME_ENGAGEMENT" });
    await w.run();
    expect(w.post("act_1/adsets")).toMatchObject({ optimization_goal: "POST_ENGAGEMENT", destination_type: "ON_POST" });
    expect(w.post("act_1/adcreatives")).toMatchObject({ object_story_spec: { link_data: { link: "https://loja.test", call_to_action: { type: "SIGN_UP", value: { link: "https://loja.test" } } } } });
  });

  it("Meta simulada (token de teste) conclui os quatro tipos sem chamar a Meta de verdade", async () => {
    for (const cfg of [
      { objective: "OUTCOME_SALES" as const, catalog: CAT, creatives: [], accounts: [{ adAccountId: "A1", pageId: "111" }] },
      { objective: "OUTCOME_LEADS" as const, leadForm: true, accounts: [{ adAccountId: "A1", pageId: "111", leadFormId: "999" }] },
      { objective: "OUTCOME_APP_PROMOTION" as const, app: APP },
      { objective: "OUTCOME_ENGAGEMENT" as const, engagementGoal: "THRUPLAY" as const },
    ]) {
      const w = worker(cfg, TOKEN_TESTE);
      await w.run();
      expect(w.calls).toEqual([]);
      expect(w.s.jobs[0]).toMatchObject({ status: "done", failed: 0 });
    }
  });

  it("vídeo de formulário leva o link no value; variações viram texto único", () => {
    const p = { creativeId: "M1", pageId: "111", url: LEAD_LINK, leadFormId: "9", texts: { primaryTexts: ["a", "b"], headlines: ["h"], descriptions: [], cta: "SIGN_UP" } };
    const spec = creativeSpec(p, { video_id: "v1", picture: "https://x.test/p.jpg" }) as Record<string, unknown>;
    expect(spec).not.toHaveProperty("asset_feed_spec");
    expect(spec.object_story_spec).toMatchObject({ video_data: { video_id: "v1", message: "a", call_to_action: { type: "SIGN_UP", value: { lead_gen_form_id: "9", link: LEAD_LINK } } } });
    expect(catalogSpec({ ...p, catalog: { productSetId: "7" }, url: "https://l.test" }).object_story_spec.template_data.message).toBe("a");
    expect(CATALOGO).toBe("catalogo");
  });
});

describe("formulários instantâneos da página", () => {
  it("usa o token da página, lista só os ativos e cai para id,name se a Meta recusar status", async () => {
    const chamadas: { token: string; path: string; fields?: unknown }[] = [];
    let recusa = true;
    const g = (async (token: string, path: string, o?: { params?: Record<string, unknown> }) => {
      chamadas.push({ token, path, fields: o?.params?.fields });
      if (path === "111") return { access_token: "PAGE_TOKEN" };
      if (o?.params?.fields === "id,name,status" && recusa) { recusa = false; throw new MetaError("x", 100, "invalid", "campo"); }
      return { data: [{ id: "1", name: "Ativo", status: "ACTIVE" }, { id: "2", name: "Velho", status: "ARCHIVED" }, { id: "3", name: "Sem status" }] };
    }) as never;
    expect(await listLeadForms("USER", undefined, "111", g)).toEqual([{ id: "1", name: "Ativo", status: "ACTIVE" }, { id: "3", name: "Sem status" }]);
    expect(chamadas.map((c) => [c.token, c.path, c.fields])).toEqual([["USER", "111", "access_token"], ["PAGE_TOKEN", "111/leadgen_forms", "id,name,status"], ["PAGE_TOKEN", "111/leadgen_forms", "id,name"]]);
  });
  it("sem token da página (perfil sem função na página) dá erro de permissão", async () => {
    const g = (async () => ({})) as never;
    await expect(listLeadForms("USER", undefined, "111", g)).rejects.toMatchObject({ kind: "permission" });
  });
});
