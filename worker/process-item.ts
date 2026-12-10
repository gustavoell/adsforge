import { MetaError, type GraphOpts } from "@/lib/meta/client";
import {
  metaFailureReason,
  resolveConnectionCredentials,
  type AppCredential,
} from "@/lib/meta/connection-apps";
import { buildMultilingualAssetFeedSpec, type LanguagesConfig } from "@/lib/bulk/languages";
import { errorKindOf } from "@/lib/bulk/queue";
import type { BulkItem, BulkJob } from "@/lib/db-types";
import { metaErrorDetail, type WorkerDb } from "./db";

type Graph = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;
export type Deps = { graph: Graph; db: WorkerDb; now: () => Date };

const MAX_ATTEMPTS = 5;
const MAX_VIDEO_WAITS = 40;
const VIDEO_WAIT_MS = 30_000;
const NO_CONN = "Esta conta não tem mais conexão. Reconecte e tente de novo.";
const PARENT_FAILED = "Item pai falhou";
const VIDEO_TIMEOUT = "O vídeo não terminou de processar na Meta.";
const GENERIC = "Falha inesperada no worker.";
const CHECK_DELAY_MS = 3 * 60_000; // Meta's lists take a while to show what was just created
// paginated same-name lookup: filtering by created_time isn't documented on the campaigns/adsets/ads edges
const LOOKUP_PAGE_SIZE = 100;
const LOOKUP_MAX_PAGES = 20;
const LOOKUP_INCOMPLETE = "Há objetos demais com este nome na Meta para conferir se já foi criado. Confira no Gerenciador de Anúncios.";

class Fail extends Error {}
// another claim took the item (this run is stale): stop without writing anything
class Lost extends Error {}
// the write may have gone through at Meta: check by name before retrying
class Uncertain extends Error {
  constructor(public cause: MetaError) { super(cause.message); }
}
// Meta rejected one of the creative's assets (the page, or the Instagram, form, app or catalog that go with it): not the account
class PageRejected extends Error {
  constructor(public cause: MetaError, public pageId: string) { super(cause.message); }
}

type AdPayload = {
  status?: string; creativeId?: string; pageId: string; instagramId?: string; url: string; urlTags?: string;
  creativeFeatures?: Record<string, boolean>; multiAdvertiser?: boolean; // missing on items created before these fields
  texts: { primaryTexts: string[]; headlines: string[]; descriptions: string[]; cta: string; displayLink?: string };
  languages?: LanguagesConfig;
  creative_fb_id?: string; video_waits?: number;
  // ad types (missing = plain link): instant form, app and catalog (no media)
  leadFormId?: string; app?: { applicationId: string; storeUrl: string }; catalog?: { productSetId: string };
};

// never ACTIVE by default: only if the user chose to activate
const statusOf = (p: Record<string, unknown>) => (p.status === "ACTIVE" ? "ACTIVE" : "PAUSED");

// Runs 1 item already marked `running`. Returns a short line for the log (no token).
export async function processItem(item: BulkItem, deps: Deps): Promise<string> {
  const { db, graph, now } = deps;
  const job = await db.getJob(item.job_id);
  let outcome: string;
  let g: Graph = graph;
  let conn = null as { id: string; name: string } | null; // filled in run(); `as` keeps TS from narrowing it to null

  const finish = async (patch: Parameters<WorkerDb["updateItem"]>[2]) => {
    if (!(await db.updateItem(item.id, item.claim_token, patch))) throw new Lost();
  };
  const own = async () => {
    if (!(await db.touch(item.id, item.claim_token))) throw new Lost();
  };
  // needs_check is only cleared on success/adoption or after an empty lookup; failing never clears it
  const fail = async (error: string, needsCheck = false, meta?: MetaError | null, kind = errorKindOf(meta?.kind, meta?.code, meta?.subcode, meta?.raw ?? meta?.message)) => {
    await finish({ status: "failed", error, error_kind: kind, ...metaErrorDetail(meta), ...(needsCheck ? { needs_check: true } : {}) });
    await db.failDescendants(item.id, PARENT_FAILED, "cascata"); // children that never ran: Cascade class, as in the reference
    return `failed: ${error}`;
  };

  try {
    outcome = await handle();
  } catch (e) {
    if (e instanceof Lost) return "abandonado: item pego por outra execução";
    throw e;
  }
  await recompute(job.id, job);
  return outcome;

  async function handle(): Promise<string> {
    try {
      return await run();
    } catch (e) {
      if (e instanceof Lost) throw e;
      if (e instanceof Fail) return await fail(e.message);
      else if (e instanceof MetaError && e.kind === "auth" && conn) {
        const msg = `Reconecte a conexão ${conn.name}`;
        const out = await fail(msg, false, e);
        await db.markConnectionExpired(conn.id, msg);
        for (const j of await db.failPendingByConnection(conn.id, msg, errorKindOf(e.kind, e.code, e.subcode, e.raw ?? e.message))) if (j !== job.id) await recompute(j);
        return out;
      } else if (e instanceof PageRejected) {
        // the page is the asset that identifies the creative: its ads in this account stop, and the account goes on with the others.
        // Doesn't switch pages: rotation doesn't react to blocks (docs/conformidade-meta.md)
        const msg = `A Meta recusou a página ou outro ativo do criativo (Instagram, formulário, app ou catálogo): ${e.cause.userMessage}`;
        const kind = errorKindOf(e.cause.kind, e.cause.code, e.cause.subcode, e.cause.raw ?? e.cause.message);
        const out = await fail(msg, false, e.cause, kind);
        const stopped = await db.failPendingByPage(item.ad_account_id, e.pageId, `${msg} (os demais anúncios desta página nesta conta foram parados)`, kind);
        const emptied = await db.failEmptyParents(stopped.parents, "Sem anúncios para criar: a Meta recusou a página dos anúncios deste item", "cascata");
        for (const j of new Set([...stopped.jobs, ...emptied])) if (j !== job.id) await recompute(j);
        return out;
      } else if (e instanceof MetaError && e.kind === "permission") {
        // missing permission applies to the whole account: insisting on the other items only piles up errors at Meta
        const msg = `Sem permissão na Meta para esta conta: ${e.userMessage}`;
        const out = await fail(msg, false, e);
        for (const j of await db.failPendingByAccount(item.ad_account_id, `${msg} (os demais itens desta conta foram parados)`, errorKindOf(e.kind, e.code, e.subcode, e.raw ?? e.message))) if (j !== job.id) await recompute(j);
        return out;
      } else if (e instanceof Uncertain || !(e instanceof MetaError) || e.kind === "rate_limit" || e.kind === "temporary") {
        const meta = e instanceof Uncertain ? e.cause : e instanceof MetaError ? e : null;
        const attempts = item.attempts + 1;
        // an error outside Meta (e.g. database) may have come after a successful POST
        const check = item.needs_check || e instanceof Uncertain || !meta;
        const kind = meta ? errorKindOf(meta.kind, meta.code, meta.subcode, meta.raw ?? meta.message) : "infra"; // outside Meta: AdsForge Infra class
        if (attempts >= MAX_ATTEMPTS) return await fail(meta?.userMessage ?? GENERIC, check, meta, kind);
        const backoff = 30_000 * 2 ** item.attempts;
        await finish({
          status: "pending", attempts,
          next_attempt_at: new Date(now().getTime() + (check ? Math.max(CHECK_DELAY_MS, backoff) : backoff)).toISOString(),
          needs_check: check,
          error: meta?.userMessage ?? GENERIC,
          error_kind: kind,
          ...metaErrorDetail(meta),
        });
        return `retry ${attempts}: ${meta ? `${meta.kind} ${meta.code}` : String((e as Error)?.message ?? e)}`;
      }
      return await fail((e as MetaError).userMessage, false, e as MetaError);
    }
  }

  async function recompute(jobId: string, before?: BulkJob) {
    const prev = before ?? (await db.getJob(jobId));
    const j = await db.recomputeJob(jobId);
    const terminal = ["done", "partial", "failed"];
    if (terminal.includes(j.status) && !terminal.includes(prev.status)) {
      await db.insertActivity({
        user_id: j.created_by, actor_name: j.created_by ? await db.memberName(j.created_by) : null, action: "bulk.concluir", target_type: "bulk_job", target_id: j.id,
        result: j.status === "done" ? "ok" : "erro", detail: { status: j.status, done: j.done, failed: j.failed },
      });
    }
  }

  async function run(): Promise<string> {
    if (item.fb_id) {
      await finish({ status: "done", error: null, error_kind: null, needs_check: false, ...metaErrorDetail() });
      return `done (já tinha fb_id ${item.fb_id})`;
    }
    const acc = await db.getAccount(item.ad_account_id);
    if (!acc.connection) throw new Fail(NO_CONN);
    const proxy = acc.connection.proxy ?? null;
    if (proxy && "blocked" in proxy) throw new Fail(proxy.blocked);
    const rawGraph: Graph = proxy ? (tk, path, opts) => graph(tk, path, { ...opts, proxy }) : graph;
    conn = acc.connection;
    const { credentials: candidates, exhaustedReason } = resolveConnectionCredentials(
      acc.connection.apps ?? [],
      acc.connection,
    );
    if (!candidates.length) {
      if (exhaustedReason === "auth") {
        throw new MetaError("Todos os apps desta conexão estão expirados.", 190, "auth", "Todos os apps desta conexão estão expirados.");
      }
      throw new Fail("Nenhum app ativo disponível nesta conexão.");
    }
    let appIdx = 0;
    const markedUsed = new Set<string>();
    const markUsedOnce = async (cand: AppCredential) => {
      if (!cand.id || markedUsed.has(cand.id)) return;
      markedUsed.add(cand.id);
      await db.markConnectionAppUsed?.(cand.id, now().toISOString());
    };
    g = (async (_token, path, opts) => {
      while (true) {
        const cand = candidates[appIdx];
        try {
          const res = await rawGraph(cand.token, path, { ...opts, appSecret: cand.appSecret });
          await markUsedOnce(cand);
          return res;
        } catch (e) {
          if (e instanceof MetaError && (e.kind === "rate_limit" || e.kind === "auth")) {
            if (cand.id) {
              const { kind, message } = metaFailureReason(e);
              await db.markConnectionAppError?.(cand.id, kind, message, now().toISOString());
            }
            if (appIdx + 1 < candidates.length) {
              appIdx++;
              continue;
            }
          }
          throw e;
        }
      }
    }) as Graph;
    const token = candidates[0].token;
    const act = acc.fb_account_id;
    let parentFb: string | undefined;
    if (item.parent_id) {
      parentFb = (await db.getItem(item.parent_id))?.fb_id ?? undefined;
      if (!parentFb) throw new Fail(PARENT_FAILED);
    }
    const lookupPath = item.level === "campaign" ? `${act}/campaigns` : item.level === "adset" ? `${parentFb}/adsets` : `${parentFb}/ads`;
    const adopt = async () => {
      const id = await lookup(lookupPath);
      if (!id) return null;
      await finish({ status: "done", fb_id: id, error: null, error_kind: null, needs_check: false, ...metaErrorDetail() });
      return `done (adotado ${id})`;
    };

    if (item.needs_check) {
      const adopted = await adopt();
      if (adopted) return adopted;
      await finish({ needs_check: false });
      item.needs_check = false;
    }

    const params = item.level === "campaign" ? { ...item.payload, status: statusOf(item.payload) }
      : item.level === "adset" ? { ...item.payload, campaign_id: parentFb, status: statusOf(item.payload) }
      : await adParams(token, act, parentFb!);
    if (!params) return "aguardando vídeo";

    const path = `${act}/${item.level === "campaign" ? "campaigns" : item.level === "adset" ? "adsets" : "ads"}`;
    let res: { id: string };
    await own();
    try {
      res = await g<{ id: string }>(token, path, { method: "POST", params });
    } catch (e) {
      if (!(e instanceof MetaError) || e.kind !== "temporary") throw e;
      const adopted = await adopt().catch(() => null);
      if (adopted) return adopted;
      throw new Uncertain(e);
    }
    await finish({ status: "done", fb_id: res.id, error: null, error_kind: null, needs_check: false, ...metaErrorDetail() });
    return `done ${res.id}`;

    // follows the pages (`after` cursor) until found: old same-name objects may fill the first page
    async function lookup(edge: string) {
      // Meta's created_time comes in seconds
      const since = Math.floor(Date.parse(job.created_at) / 1000) * 1000;
      let after: string | undefined;
      for (let i = 0; i < LOOKUP_MAX_PAGES; i++) {
        const r = await g<{ data?: { id: string; name: string; created_time: string }[]; paging?: { next?: string; cursors?: { after?: string } } }>(token, edge, {
          params: { filtering: [{ field: "name", operator: "EQUAL", value: item.name }], fields: "id,name,created_time", limit: LOOKUP_PAGE_SIZE, ...(after ? { after } : {}) },
        });
        const recent = (r.data ?? []).filter((o) => o.name === item.name && Date.parse(o.created_time) >= since);
        // names may repeat: doesn't adopt what any other item (from any job) already uses
        const taken = await db.fbIdsTaken(recent.map((o) => o.id));
        const free = recent.find((o) => !taken.includes(o.id));
        if (free) return free.id;
        after = r.paging?.next ? r.paging.cursors?.after : undefined;
        if (!after) return null;
      }
      // without checking everything we can't say it doesn't exist: creating again could duplicate
      throw new Fail(LOOKUP_INCOMPLETE);
    }
  }

  // ensures media + creative; null = video still processing (item rescheduled)
  async function adParams(token: string, act: string, adsetId: string): Promise<Record<string, unknown> | null> {
    const p = item.payload as unknown as AdPayload;
    let creativeId = p.creative_fb_id;
    if (!creativeId && p.catalog) {
      creativeId = await createCreative(catalogSpec(p));
      item.payload = { ...item.payload, creative_fb_id: creativeId };
      await finish({ payload: item.payload });
    }
    if (!creativeId) {
      if (!p.creativeId) throw new Fail("Mídia não encontrada na biblioteca.");
      const media = await db.getMedia(p.creativeId);
      if (!media) throw new Fail("Mídia não encontrada na biblioteca.");
      let adMedia: AdMedia;
      if (media.kind === "video") {
        let up = await db.getMediaUpload(media.id, item.ad_account_id);
        if (!up?.fb_video_id) {
          const url = await db.signedMediaUrl(media.storage_path, 3600);
          await own();
          const r = await g<{ id: string }>(token, `${act}/advideos`, { method: "POST", params: { file_url: url } });
          up = { media_id: media.id, ad_account_id: item.ad_account_id, fb_hash: up?.fb_hash ?? null, fb_video_id: r.id };
          await db.saveMediaUpload(up);
        }
        const v = await g<{ status?: string | { video_status?: string }; picture?: string }>(token, up.fb_video_id!, { params: { fields: "status,picture" } });
        const vs = typeof v.status === "string" ? v.status : v.status?.video_status;
        // no thumbnail yet also means "not ready": the video creative needs it
        if (vs !== "ready" || !v.picture) {
          const waits = p.video_waits ?? 0;
          if (waits >= MAX_VIDEO_WAITS) throw new Fail(VIDEO_TIMEOUT);
          // waiting for the video isn't an error: clears a previous attempt's error so the Queue doesn't say the item is waiting on Meta's limit
          await finish({ status: "pending", next_attempt_at: new Date(now().getTime() + VIDEO_WAIT_MS).toISOString(), error: null, error_kind: null, ...metaErrorDetail(), payload: { ...item.payload, video_waits: waits + 1 } });
          return null;
        }
        // thumbnail deleted after the video's getMedia: goes on with Meta's thumbnail
        const thumbnail = media.thumbnail_media_id ? await db.getMedia(media.thumbnail_media_id) : null;
        adMedia = { video_id: up.fb_video_id!, picture: v.picture, ...(thumbnail ? { imageHash: await imageHashOf(thumbnail) } : {}) };
      } else adMedia = { hash: await imageHashOf(media) };
      creativeId = await createCreative(creativeSpec(p, adMedia));
      // save now: an ad retry doesn't recreate the creative
      item.payload = { ...item.payload, creative_fb_id: creativeId };
      await finish({ payload: item.payload });
    }
    return { name: item.name, adset_id: adsetId, creative: { creative_id: creativeId }, status: statusOf(item.payload) };

    // once per account (cached in media_uploads): applies to the ad image and to the video thumbnail
    async function imageHashOf(m: { id: string; storage_path: string }): Promise<string> {
      const up = await db.getMediaUpload(m.id, item.ad_account_id);
      if (up?.fb_hash) return up.fb_hash;
      const bytes = (await db.downloadMedia(m.storage_path)).toString("base64");
      await own();
      const r = await g<{ images?: Record<string, { hash: string }> }>(token, `${act}/adimages`, { method: "POST", params: { bytes } });
      const hash = Object.values(r.images ?? {})[0]?.hash;
      if (!hash) throw new Fail("A Meta não devolveu o hash da imagem.");
      await db.saveMediaUpload({ media_id: m.id, ad_account_id: item.ad_account_id, fb_hash: hash, fb_video_id: up?.fb_video_id ?? null });
      return hash;
    }

    // creating the creative is the only step that carries the page: there, a permission refusal (or an error the classifier
    // labels as page permission) belongs to the page, and must not stop the whole account
    async function createCreative(spec: Record<string, unknown>): Promise<string> {
      await own();
      try {
        return (await g<{ id: string }>(token, `${act}/adcreatives`, { method: "POST", params: { name: item.name, ...spec } })).id;
      } catch (e) {
        if (e instanceof MetaError && (e.kind === "permission" || errorKindOf(e.kind, e.code, e.subcode, e.raw ?? e.message) === "pagina_permissao")) throw new PageRejected(e, p.pageId);
        throw e;
      }
    }
  }
}

// wizard key (Ads step) -> Meta creative_features_spec feature (v27.0 AdCreativeFeaturesSpec fields)
const META_CREATIVE_FEATURES: Record<string, string> = {
  stickerCta: "creative_stickers", textImprovements: "text_optimizations", imageTouchUps: "image_touchups",
  dynamicDescription: "description_automation", siteExtensions: "site_extensions", relevantComments: "inline_comment",
  // enhance_cta: Ads Manager's "Enhance CTA", in the creative_features_spec table at
  // developers.facebook.com/docs/marketing-api/creative/advantage-creative/get-started (examples on v27.0)
  // shortcut: the v27.0 creative_features_spec reference doesn't list enhance_cta (only the guide does): sent only when on, so it doesn't break the other creatives; send OPT_OUT too once Meta confirms the key
  enhanceCta: "enhance_cta",
};

// Advantage+ Creative and Multi-Advertiser: whatever wasn't turned on goes OPT_OUT (without the field Meta turns on relevant comments,
// dynamic description and multi-advertiser); an item created before these fields goes on without them, as it was.
// Exception: product_extensions always goes OPT_OUT, even on old items: from v27.0 Meta may on its own turn on
// showing catalog products next to the media, and the documented opt-out is this enroll_status (the wizard has no option for it)
// shortcut: productTags and videoEffects stay at Meta's default: the docs have no key with those names (an invalid key
// breaks creative creation); turn on when Meta documents them
const creativeFeaturesOf = (p: AdPayload) => ({
  degrees_of_freedom_spec: {
    creative_features_spec: {
      product_extensions: { enroll_status: "OPT_OUT" },
      ...(p.creativeFeatures ? Object.fromEntries(Object.entries(META_CREATIVE_FEATURES).filter(([k]) => k !== "enhanceCta" || p.creativeFeatures?.[k]).map(([k, metaKey]) => [metaKey, { enroll_status: p.creativeFeatures?.[k] ? "OPT_IN" : "OPT_OUT" }])) : {}),
    },
  },
  ...(p.multiAdvertiser !== undefined ? { contextual_multi_ads: { enroll_status: p.multiAdvertiser ? "OPT_IN" : "OPT_OUT" } } : {}),
});
const storyOf = (p: AdPayload) => ({ page_id: p.pageId, ...(p.instagramId ? { instagram_user_id: p.instagramId } : {}) });

// imageHash: thumbnail chosen in the library, replacing the thumbnail (picture) generated by Meta
type AdMedia = { hash: string } | { video_id: string; picture?: string; imageHash?: string };

export function creativeSpec(p: AdPayload, m: AdMedia) {
  const t = p.texts;
  const story = storyOf(p);
  // form: the value carries the lead_gen_form_id (on video also the link, which has no field of its own); app: INSTALL_MOBILE_APP with the app and the store
  const cta = p.leadFormId ? { type: t.cta, value: { lead_gen_form_id: p.leadFormId, ...("hash" in m ? {} : { link: p.url }) } }
    : p.app ? { type: "INSTALL_MOBILE_APP", value: { application: p.app.applicationId, link: p.url } }
    : { type: t.cta, value: { link: p.url } };
  const singleText = !!p.leadFormId || !!p.app; // a single text (expand warns about it)
  const multi = !singleText && (t.primaryTexts.length > 1 || t.headlines.length > 1 || t.descriptions.length > 1);
  const tags = p.urlTags && !singleText ? { url_tags: p.urlTags } : {}; // URL parameters don't apply to the form or the app store
  const features = creativeFeaturesOf(p);
  if (!singleText && p.languages?.enabled && p.languages.translations.length > 0) {
    return {
      ...tags,
      ...features,
      object_story_spec: story,
      asset_feed_spec: buildMultilingualAssetFeedSpec({
        media: "hash" in m ? { kind: "image", hash: m.hash } : { kind: "video", videoId: m.video_id, ...(m.imageHash ? { thumbnailHash: m.imageHash } : { thumbnailUrl: m.picture }) },
        defaultLocale: p.languages.defaultLocale,
        defaultTexts: { ...t, url: p.url },
        translations: p.languages.translations,
      }),
    };
  }
  if (!multi) {
    const [message, headline, description] = [t.primaryTexts[0], t.headlines[0], t.descriptions[0]];
    return {
      ...tags,
      ...features,
      object_story_spec: "hash" in m
        ? { ...story, link_data: { image_hash: m.hash, link: p.url, message, name: headline, description, call_to_action: cta } }
        : { ...story, video_data: { video_id: m.video_id, ...(m.imageHash ? { image_hash: m.imageHash } : { image_url: m.picture }), message, title: headline, link_description: description, call_to_action: cta } },
    };
  }
  const texts = (l: string[]) => (l.length ? l.map((text) => ({ text })) : undefined);
  return {
    ...tags,
    ...features,
    object_story_spec: story,
    asset_feed_spec: {
      bodies: texts(t.primaryTexts),
      titles: texts(t.headlines),
      descriptions: texts(t.descriptions),
      link_urls: [{ website_url: p.url, ...(t.displayLink ? { display_url: t.displayLink } : {}) }],
      ...("hash" in m ? { images: [{ hash: m.hash }] } : { videos: [{ video_id: m.video_id, ...(m.imageHash ? { thumbnail_hash: m.imageHash } : { thumbnail_url: m.picture }) }] }),
      call_to_action_types: [t.cta],
      ad_formats: ["hash" in m ? "SINGLE_IMAGE" : "SINGLE_VIDEO"],
      optimization_type: "DEGREES_OF_FREEDOM",
    },
  };
}

// catalog (Advantage+ Catalog Ads > Get Started guide): template in object_story_spec and the product set on the creative;
// the link is usually replaced by the product's from the feed and call_to_action goes without a value
export function catalogSpec(p: AdPayload) {
  const t = p.texts;
  return {
    ...(p.urlTags ? { url_tags: p.urlTags } : {}),
    ...creativeFeaturesOf(p),
    object_story_spec: { ...storyOf(p), template_data: { link: p.url, message: t.primaryTexts[0], name: t.headlines[0], description: t.descriptions[0], call_to_action: { type: t.cta } } },
    product_set_id: p.catalog!.productSetId,
  };
}
