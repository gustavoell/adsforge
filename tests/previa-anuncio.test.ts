import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BulkConfig } from "@/lib/bulk/schema";
import { FORMATOS_PREVIA, iframeDaPrevia, urlPreviaValida } from "@/app/(app)/criar-campanha/previa";

const C = "00000000-0000-4000-8000-00000000000c";
const MEDIA = "00000000-0000-4000-8000-0000000000aa";

const estado = vi.hoisted(() => ({
  me: { userId: "u", role: "dono" as "dono" | "gestor" | "visualizador", allowedAccountIds: new Set<string>() },
  tabelas: {} as Record<string, Record<string, unknown>[]>,
  chamadas: [] as { path: string; opts: Record<string, unknown> }[],
  tokenPedido: 0,
  resposta: (() => ({})) as (path: string, opts: Record<string, unknown>) => unknown,
}));

// banco falso (await no builder, como o Supabase): `.eq` filtra as linhas
const tabela = (nome: string) => {
  let linhas = estado.tabelas[nome] ?? [];
  const b = {
    select: () => b,
    eq: (col: string, v: unknown) => { linhas = linhas.filter((l) => l[col] === v); return b; },
    in: () => b,
    maybeSingle: async () => ({ data: linhas[0] ?? null, error: null }),
    upsert: async () => ({ error: null }),
  };
  return b;
};
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => estado.me }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: tabela }) }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({ from: tabela, storage: { from: () => ({ download: async () => ({ data: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } }) }) } }),
}));
vi.mock("@/lib/bulk/ctx", () => ({
  loadCtx: async () => ({ accountNames: { [C]: "Conta C" }, accountCurrencies: { [C]: "BRL" }, accountTimezones: {}, creativeNames: { [MEDIA]: "Criativo A" }, now: new Date("2026-12-01T12:00:00Z") }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => { estado.tokenPedido++; return { token: "tok", appSecret: "seg", fb: "act_123", currency: "BRL", proxy: { protocol: "http", host: "p", port: 1 }, connectionId: "conn1" }; },
  withAccountTokenFallback: (t: { token: string; appSecret: string; proxy: unknown }, fn: (c: unknown) => unknown) => fn({ token: t.token, appSecret: t.appSecret, proxy: t.proxy }),
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graph: async (_tk: string, path: string, opts: Record<string, unknown>) => { estado.chamadas.push({ path, opts }); return estado.resposta(path, opts); },
}));

const { previaAnuncio } = await import("@/app/(app)/criar-campanha/preview-actions");

const cfg = {
  accounts: [{ adAccountId: C, pageId: "p1" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: [MEDIA], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  texts: { primaryTexts: ["Texto principal"], headlines: ["Título"], descriptions: ["Descrição"], url: "https://loja.exemplo.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C", adset: "", ad: "" }, activateOnPublish: false,
} satisfies BulkConfig;

const IFRAME = '<iframe src="https://www.facebook.com/ads/api/preview_iframe.php?d=AQ1&amp;t=AQ2" width="320" height="568" scrolling="yes" style="border: none;"></iframe>';

beforeEach(() => {
  estado.me = { userId: "u", role: "dono", allowedAccountIds: new Set() };
  estado.tabelas = {
    media: [{ id: MEDIA, kind: "image", storage_path: "x.jpg", status: "ready" }],
    media_uploads: [{ media_id: MEDIA, ad_account_id: C, fb_hash: "hash-1", fb_video_id: null }],
    pages: [{ fb_page_id: "p1", connection_id: "conn1", can_advertise: true }],
    ad_accounts: [{ id: C, name: "Conta C", connection_id: "conn1", status: "ativa", archived: false }],
  };
  estado.chamadas = [];
  estado.tokenPedido = 0;
  estado.resposta = () => ({ data: [{ body: IFRAME }] });
});

describe("iframeDaPrevia / urlPreviaValida", () => {
  it("extrai só o src do iframe da Meta, com &amp; decodificado e o tamanho", () => {
    expect(iframeDaPrevia(IFRAME)).toEqual({ src: "https://www.facebook.com/ads/api/preview_iframe.php?d=AQ1&t=AQ2", width: 320, height: 568 });
    expect(iframeDaPrevia("<iframe src='https://scontent.xx.fbcdn.net/v/p.html'></iframe>")?.src).toBe("https://scontent.xx.fbcdn.net/v/p.html");
  });
  it("recusa host fora da Meta, http, porta, credenciais e src ausente", () => {
    for (const src of [
      "http://www.facebook.com/ads/api/preview_iframe.php",
      "https://facebook.com.evil.com/x",
      "https://evilfacebook.com/x",
      "https://www.facebook.com:8443/x",
      "https://user:pw@www.facebook.com/x",
      "javascript:alert(1)",
      "//www.facebook.com/x",
    ]) {
      expect(urlPreviaValida(src), src).toBe(false);
      expect(iframeDaPrevia(`<iframe src="${src}"></iframe>`), src).toBeNull();
    }
    expect(iframeDaPrevia('<iframe data-src="https://www.facebook.com/x"></iframe>')).toBeNull();
    expect(iframeDaPrevia('<div src="https://www.facebook.com/x"></div>')).toBeNull();
    expect(iframeDaPrevia(undefined)).toBeNull();
  });
});

describe("previaAnuncio", () => {
  it("sem canView na conta não pede token nem chama a Meta", async () => {
    estado.me = { userId: "u", role: "gestor", allowedAccountIds: new Set(["outra"]) };
    expect(await previaAnuncio(cfg)).toEqual({ ok: false, error: "Você não tem permissão para ver esta conta." });
    expect(estado.tokenPedido).toBe(0);
    expect(estado.chamadas).toEqual([]);
  });

  it("pede generatepreviews do 1º anúncio em Feed, Stories e Reels, com o criativo do worker e pelo proxy da conta", async () => {
    const r = await previaAnuncio(cfg);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.formatos.map((f) => f.ok && f.iframe.src)).toEqual(Array(3).fill("https://www.facebook.com/ads/api/preview_iframe.php?d=AQ1&t=AQ2"));
    expect(estado.chamadas.map((c) => c.path)).toEqual(Array(3).fill("act_123/generatepreviews"));
    expect(estado.chamadas.map((c) => (c.opts.params as { ad_format: string }).ad_format)).toEqual(["MOBILE_FEED_STANDARD", "FACEBOOK_STORY_MOBILE", "FACEBOOK_REELS_MOBILE"]);
    expect(FORMATOS_PREVIA.map((f) => f.rotulo)).toEqual(["Feed (celular)", "Stories", "Reels"]);
    for (const c of estado.chamadas) {
      expect(c.opts.method).toBeUndefined(); // GET
      expect(c.opts.proxy).toEqual({ protocol: "http", host: "p", port: 1 });
      expect(c.opts.appSecret).toBe("seg");
      const creative = (c.opts.params as { creative: { object_story_spec: unknown } }).creative;
      expect(creative.object_story_spec).toEqual({
        page_id: "p1",
        link_data: { image_hash: "hash-1", link: "https://loja.exemplo.com", message: "Texto principal", name: "Título", description: "Descrição", call_to_action: { type: "SHOP_NOW", value: { link: "https://loja.exemplo.com" } } },
      });
    }
  });

  it("imagem ainda não enviada à conta: sobe em adimages e usa o hash novo", async () => {
    estado.tabelas.media_uploads = [];
    estado.resposta = (path) => (path.endsWith("/adimages") ? { images: { "x.jpg": { hash: "novo-hash" } } } : { data: [{ body: IFRAME }] });
    expect((await previaAnuncio(cfg)).ok).toBe(true);
    expect(estado.chamadas[0]).toMatchObject({ path: "act_123/adimages", opts: { method: "POST", params: { bytes: "AQID" } } });
    expect((estado.chamadas[1].opts.params as { creative: { object_story_spec: { link_data: { image_hash: string } } } }).creative.object_story_spec.link_data.image_hash).toBe("novo-hash");
  });

  it("vídeo com capa na biblioteca: sobe a capa em adimages e a prévia usa video_data.image_hash, como o worker", async () => {
    const CAPA = "00000000-0000-4000-8000-0000000000bb";
    estado.tabelas.media = [{ id: MEDIA, kind: "video", storage_path: "v.mp4", status: "ready", thumbnail_media_id: CAPA }, { id: CAPA, kind: "image", storage_path: "capa.jpg", status: "ready" }];
    estado.tabelas.media_uploads = [{ media_id: MEDIA, ad_account_id: C, fb_hash: null, fb_video_id: "v1" }];
    estado.resposta = (path) => (path === "v1" ? { status: "ready", picture: "https://pic.test/p.jpg" } : path.endsWith("/adimages") ? { images: { "capa.jpg": { hash: "hcapa" } } } : { data: [{ body: IFRAME }] });
    expect((await previaAnuncio(cfg)).ok).toBe(true);
    expect(estado.chamadas.slice(0, 2).map((c) => c.path)).toEqual(["v1", "act_123/adimages"]);
    const vd = (estado.chamadas[2].opts.params as { creative: { object_story_spec: { video_data: Record<string, unknown> } } }).creative.object_story_spec.video_data;
    expect(vd).toMatchObject({ video_id: "v1", image_hash: "hcapa" });
    expect(vd).not.toHaveProperty("image_url");
  });

  it("visualizador vê a conta mas não sobe mídia nova", async () => {
    estado.me = { userId: "u", role: "visualizador", allowedAccountIds: new Set([C]) };
    estado.tabelas.media_uploads = [];
    expect(await previaAnuncio(cfg)).toEqual({ ok: false, error: "A mídia ainda não foi enviada para esta conta e você não pode enviar mídia nela." });
    expect(estado.chamadas).toEqual([]);
  });

  it("conta arquivada não pede token nem chama a Meta", async () => {
    estado.tabelas.ad_accounts = [{ id: C, name: "Conta C", connection_id: "conn1", status: "ativa", archived: true }];
    expect(await previaAnuncio(cfg)).toEqual({ ok: false, error: "Conta C: Conta arquivada." });
    expect(estado.tokenPedido).toBe(0);
    expect(estado.chamadas).toEqual([]);
  });

  it("página sem permissão para anunciar não chama a Meta", async () => {
    estado.tabelas.pages = [{ fb_page_id: "p1", connection_id: "conn1", can_advertise: false }];
    expect(await previaAnuncio(cfg)).toEqual({ ok: false, error: "Página sem permissão para anunciar." });
    expect(estado.chamadas).toEqual([]);
  });

  it("erro num formato só aparece naquela aba; HTML fora da Meta é recusado", async () => {
    estado.resposta = (_p, opts) => {
      const f = (opts.params as { ad_format: string }).ad_format;
      if (f === "FACEBOOK_STORY_MOBILE") return { data: [{ body: '<iframe src="https://evil.example/x"></iframe>' }] };
      return { data: [{ body: IFRAME }] };
    };
    const r = await previaAnuncio(cfg);
    expect(r.ok && r.formatos.map((f) => f.ok)).toEqual([true, false, true]);
  });
});
