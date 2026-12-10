import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BulkConfig } from "@/lib/bulk/schema";
import { PREVIEW_FORMATS, previewIframe, isValidPreviewUrl } from "@/app/(app)/criar-campanha/preview";

const C = "00000000-0000-4000-8000-00000000000c";
const MEDIA = "00000000-0000-4000-8000-0000000000aa";

const state = vi.hoisted(() => ({
  me: { userId: "u", role: "dono" as "dono" | "gestor" | "visualizador", allowedAccountIds: new Set<string>() },
  tables: {} as Record<string, Record<string, unknown>[]>,
  calls: [] as { path: string; opts: Record<string, unknown> }[],
  tokenRequests: 0,
  response: (() => ({})) as (path: string, opts: Record<string, unknown>) => unknown,
}));

// fake database (await on the builder, like Supabase): `.eq` filters the rows
const table = (name: string) => {
  let rows = state.tables[name] ?? [];
  const b = {
    select: () => b,
    eq: (col: string, v: unknown) => { rows = rows.filter((l) => l[col] === v); return b; },
    in: () => b,
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    upsert: async () => ({ error: null }),
  };
  return b;
};
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => state.me }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: table }) }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({ from: table, storage: { from: () => ({ download: async () => ({ data: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } }) }) } }),
}));
vi.mock("@/lib/bulk/ctx", () => ({
  loadCtx: async () => ({ accountNames: { [C]: "Conta C" }, accountCurrencies: { [C]: "BRL" }, accountTimezones: {}, creativeNames: { [MEDIA]: "Criativo A" }, now: new Date("2026-12-01T12:00:00Z") }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => { state.tokenRequests++; return { token: "tok", appSecret: "seg", fb: "act_123", currency: "BRL", proxy: { protocol: "http", host: "p", port: 1 }, connectionId: "conn1" }; },
  withAccountTokenFallback: (t: { token: string; appSecret: string; proxy: unknown }, fn: (c: unknown) => unknown) => fn({ token: t.token, appSecret: t.appSecret, proxy: t.proxy }),
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graph: async (_tk: string, path: string, opts: Record<string, unknown>) => { state.calls.push({ path, opts }); return state.response(path, opts); },
}));

const { previewAd } = await import("@/app/(app)/criar-campanha/preview-actions");

const cfg = {
  accounts: [{ adAccountId: C, pageId: "p1" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: [MEDIA], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  texts: { primaryTexts: ["Texto principal"], headlines: ["Título"], descriptions: ["Descrição"], url: "https://loja.exemplo.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C", adset: "", ad: "" }, activateOnPublish: false,
} satisfies BulkConfig;

const IFRAME = '<iframe src="https://www.facebook.com/ads/api/preview_iframe.php?d=AQ1&amp;t=AQ2" width="320" height="568" scrolling="yes" style="border: none;"></iframe>';

beforeEach(() => {
  state.me = { userId: "u", role: "dono", allowedAccountIds: new Set() };
  state.tables = {
    media: [{ id: MEDIA, kind: "image", storage_path: "x.jpg", status: "ready" }],
    media_uploads: [{ media_id: MEDIA, ad_account_id: C, fb_hash: "hash-1", fb_video_id: null }],
    pages: [{ fb_page_id: "p1", connection_id: "conn1", can_advertise: true }],
    ad_accounts: [{ id: C, name: "Conta C", connection_id: "conn1", status: "ativa", archived: false }],
  };
  state.calls = [];
  state.tokenRequests = 0;
  state.response = () => ({ data: [{ body: IFRAME }] });
});

describe("previewIframe / isValidPreviewUrl", () => {
  it("extracts only the src of Meta's iframe, with &amp; decoded, and the size", () => {
    expect(previewIframe(IFRAME)).toEqual({ src: "https://www.facebook.com/ads/api/preview_iframe.php?d=AQ1&t=AQ2", width: 320, height: 568 });
    expect(previewIframe("<iframe src='https://scontent.xx.fbcdn.net/v/p.html'></iframe>")?.src).toBe("https://scontent.xx.fbcdn.net/v/p.html");
  });
  it("rejects a non-Meta host, http, port, credentials and a missing src", () => {
    for (const src of [
      "http://www.facebook.com/ads/api/preview_iframe.php",
      "https://facebook.com.evil.com/x",
      "https://evilfacebook.com/x",
      "https://www.facebook.com:8443/x",
      "https://user:pw@www.facebook.com/x",
      "javascript:alert(1)",
      "//www.facebook.com/x",
    ]) {
      expect(isValidPreviewUrl(src), src).toBe(false);
      expect(previewIframe(`<iframe src="${src}"></iframe>`), src).toBeNull();
    }
    expect(previewIframe('<iframe data-src="https://www.facebook.com/x"></iframe>')).toBeNull();
    expect(previewIframe('<div src="https://www.facebook.com/x"></div>')).toBeNull();
    expect(previewIframe(undefined)).toBeNull();
  });
});

describe("previewAd", () => {
  it("without canView on the account doesn't request a token or call Meta", async () => {
    state.me = { userId: "u", role: "gestor", allowedAccountIds: new Set(["outra"]) };
    expect(await previewAd(cfg)).toEqual({ ok: false, error: "Você não tem permissão para ver esta conta." });
    expect(state.tokenRequests).toBe(0);
    expect(state.calls).toEqual([]);
  });

  it("requests generatepreviews for the 1st ad in Feed, Stories and Reels, with the worker's creative and through the account's proxy", async () => {
    const r = await previewAd(cfg);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.formats.map((f) => f.ok && f.iframe.src)).toEqual(Array(3).fill("https://www.facebook.com/ads/api/preview_iframe.php?d=AQ1&t=AQ2"));
    expect(state.calls.map((c) => c.path)).toEqual(Array(3).fill("act_123/generatepreviews"));
    expect(state.calls.map((c) => (c.opts.params as { ad_format: string }).ad_format)).toEqual(["MOBILE_FEED_STANDARD", "FACEBOOK_STORY_MOBILE", "FACEBOOK_REELS_MOBILE"]);
    expect(PREVIEW_FORMATS.map((f) => f.label)).toEqual(["Feed (celular)", "Stories", "Reels"]);
    for (const c of state.calls) {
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

  it("image not yet uploaded to the account: uploads it via adimages and uses the new hash", async () => {
    state.tables.media_uploads = [];
    state.response = (path) => (path.endsWith("/adimages") ? { images: { "x.jpg": { hash: "novo-hash" } } } : { data: [{ body: IFRAME }] });
    expect((await previewAd(cfg)).ok).toBe(true);
    expect(state.calls[0]).toMatchObject({ path: "act_123/adimages", opts: { method: "POST", params: { bytes: "AQID" } } });
    expect((state.calls[1].opts.params as { creative: { object_story_spec: { link_data: { image_hash: string } } } }).creative.object_story_spec.link_data.image_hash).toBe("novo-hash");
  });

  it("video with a thumbnail in the library: uploads the thumbnail via adimages and the preview uses video_data.image_hash, like the worker", async () => {
    const THUMB = "00000000-0000-4000-8000-0000000000bb";
    state.tables.media = [{ id: MEDIA, kind: "video", storage_path: "v.mp4", status: "ready", thumbnail_media_id: THUMB }, { id: THUMB, kind: "image", storage_path: "capa.jpg", status: "ready" }];
    state.tables.media_uploads = [{ media_id: MEDIA, ad_account_id: C, fb_hash: null, fb_video_id: "v1" }];
    state.response = (path) => (path === "v1" ? { status: "ready", picture: "https://pic.test/p.jpg" } : path.endsWith("/adimages") ? { images: { "capa.jpg": { hash: "hcapa" } } } : { data: [{ body: IFRAME }] });
    expect((await previewAd(cfg)).ok).toBe(true);
    expect(state.calls.slice(0, 2).map((c) => c.path)).toEqual(["v1", "act_123/adimages"]);
    const vd = (state.calls[2].opts.params as { creative: { object_story_spec: { video_data: Record<string, unknown> } } }).creative.object_story_spec.video_data;
    expect(vd).toMatchObject({ video_id: "v1", image_hash: "hcapa" });
    expect(vd).not.toHaveProperty("image_url");
  });

  it("a viewer sees the account but doesn't upload new media", async () => {
    state.me = { userId: "u", role: "visualizador", allowedAccountIds: new Set([C]) };
    state.tables.media_uploads = [];
    expect(await previewAd(cfg)).toEqual({ ok: false, error: "A mídia ainda não foi enviada para esta conta e você não pode enviar mídia nela." });
    expect(state.calls).toEqual([]);
  });

  it("an archived account doesn't request a token or call Meta", async () => {
    state.tables.ad_accounts = [{ id: C, name: "Conta C", connection_id: "conn1", status: "ativa", archived: true }];
    expect(await previewAd(cfg)).toEqual({ ok: false, error: "Conta C: Conta arquivada." });
    expect(state.tokenRequests).toBe(0);
    expect(state.calls).toEqual([]);
  });

  it("a page without permission to advertise doesn't call Meta", async () => {
    state.tables.pages = [{ fb_page_id: "p1", connection_id: "conn1", can_advertise: false }];
    expect(await previewAd(cfg)).toEqual({ ok: false, error: "Página sem permissão para anunciar." });
    expect(state.calls).toEqual([]);
  });

  it("an error in one format only shows in that tab; non-Meta HTML is rejected", async () => {
    state.response = (_p, opts) => {
      const f = (opts.params as { ad_format: string }).ad_format;
      if (f === "FACEBOOK_STORY_MOBILE") return { data: [{ body: '<iframe src="https://evil.example/x"></iframe>' }] };
      return { data: [{ body: IFRAME }] };
    };
    const r = await previewAd(cfg);
    expect(r.ok && r.formats.map((f) => f.ok)).toEqual([true, false, true]);
  });
});
