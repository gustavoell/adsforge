import { MetaError, type GraphOpts } from "@/lib/meta/client";
import {
  metaFailureReason,
  resolveConnectionCredentials,
  type AppCredential,
} from "@/lib/meta/connection-apps";
import { buildMultilingualAssetFeedSpec, type LanguagesConfig } from "@/lib/bulk/languages";
import { errorKindOf } from "@/lib/bulk/queue";
import type { BulkItem, BulkJob } from "@/lib/db-types";
import { detalheDoErro, type WorkerDb } from "./db";

type Graph = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;
export type Deps = { graph: Graph; db: WorkerDb; now: () => Date };

const MAX_ATTEMPTS = 5;
const MAX_VIDEO_WAITS = 40;
const VIDEO_WAIT_MS = 30_000;
const NO_CONN = "Esta conta não tem mais conexão. Reconecte e tente de novo.";
const PARENT_FAILED = "Item pai falhou";
const VIDEO_TIMEOUT = "O vídeo não terminou de processar na Meta.";
const GENERIC = "Falha inesperada no worker.";
const CHECK_DELAY_MS = 3 * 60_000; // listas da Meta demoram a mostrar o que acabou de ser criado
// busca de homônimos paginada: o filtro por created_time não é documentado nas arestas campaigns/adsets/ads
const LOOKUP_PAGE_SIZE = 100;
const LOOKUP_MAX_PAGES = 20;
const LOOKUP_INCOMPLETO = "Há objetos demais com este nome na Meta para conferir se já foi criado. Confira no Gerenciador de Anúncios.";

class Fail extends Error {}
// outro claim pegou o item (esta execução ficou velha): para sem gravar nada
class Lost extends Error {}
// a escrita pode ter sido executada na Meta: confere pelo nome antes de tentar de novo
class Uncertain extends Error {
  constructor(public cause: MetaError) { super(cause.message); }
}
// a Meta recusou um ativo do criativo (a página, ou o Instagram, formulário, app ou catálogo que vão junto): não é a conta
class PaginaRecusada extends Error {
  constructor(public cause: MetaError, public pageId: string) { super(cause.message); }
}

type AdPayload = {
  status?: string; creativeId?: string; pageId: string; instagramId?: string; url: string; urlTags?: string;
  creativeFeatures?: Record<string, boolean>; multiAdvertiser?: boolean; // ausentes em itens anteriores a estes campos
  texts: { primaryTexts: string[]; headlines: string[]; descriptions: string[]; cta: string; displayLink?: string };
  languages?: LanguagesConfig;
  creative_fb_id?: string; video_waits?: number;
  // tipos de anúncio (ausentes = link comum): formulário instantâneo, app e catálogo (sem mídia)
  leadFormId?: string; app?: { applicationId: string; storeUrl: string }; catalog?: { productSetId: string };
};

// nunca ACTIVE por padrão: só se o usuário escolheu ativar
const statusOf = (p: Record<string, unknown>) => (p.status === "ACTIVE" ? "ACTIVE" : "PAUSED");

// Executa 1 item já marcado `running`. Devolve uma linha curta para o log (sem token).
export async function processItem(item: BulkItem, deps: Deps): Promise<string> {
  const { db, graph, now } = deps;
  const job = await db.getJob(item.job_id);
  let outcome: string;
  let g: Graph = graph;
  let conn = null as { id: string; name: string } | null; // preenchida em run(); `as` evita o TS estreitar para null

  const finish = async (patch: Parameters<WorkerDb["updateItem"]>[2]) => {
    if (!(await db.updateItem(item.id, item.claim_token, patch))) throw new Lost();
  };
  const own = async () => {
    if (!(await db.touch(item.id, item.claim_token))) throw new Lost();
  };
  // needs_check só é limpo em sucesso/adoção ou após lookup vazio; falhar nunca o limpa
  const fail = async (error: string, needsCheck = false, meta?: MetaError | null, kind = errorKindOf(meta?.kind, meta?.code, meta?.subcode, meta?.raw ?? meta?.message)) => {
    await finish({ status: "failed", error, error_kind: kind, ...detalheDoErro(meta), ...(needsCheck ? { needs_check: true } : {}) });
    await db.failDescendants(item.id, PARENT_FAILED, "cascata"); // filhos que nunca rodaram: classe Cascade, como na referência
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
      } else if (e instanceof PaginaRecusada) {
        // a página é o ativo que identifica o criativo: param os anúncios dela nesta conta, e a conta segue com as outras.
        // Não troca de página: o rodízio não reage a bloqueios (docs/conformidade-meta.md)
        const msg = `A Meta recusou a página ou outro ativo do criativo (Instagram, formulário, app ou catálogo): ${e.cause.userMessage}`;
        const kind = errorKindOf(e.cause.kind, e.cause.code, e.cause.subcode, e.cause.raw ?? e.cause.message);
        const out = await fail(msg, false, e.cause, kind);
        const parados = await db.failPendingByPage(item.ad_account_id, e.pageId, `${msg} (os demais anúncios desta página nesta conta foram parados)`, kind);
        const vazios = await db.failEmptyParents(parados.parents, "Sem anúncios para criar: a Meta recusou a página dos anúncios deste item", "cascata");
        for (const j of new Set([...parados.jobs, ...vazios])) if (j !== job.id) await recompute(j);
        return out;
      } else if (e instanceof MetaError && e.kind === "permission") {
        // sem permissão vale para a conta inteira: insistir nos outros itens só acumula erros na Meta
        const msg = `Sem permissão na Meta para esta conta: ${e.userMessage}`;
        const out = await fail(msg, false, e);
        for (const j of await db.failPendingByAccount(item.ad_account_id, `${msg} (os demais itens desta conta foram parados)`, errorKindOf(e.kind, e.code, e.subcode, e.raw ?? e.message))) if (j !== job.id) await recompute(j);
        return out;
      } else if (e instanceof Uncertain || !(e instanceof MetaError) || e.kind === "rate_limit" || e.kind === "temporary") {
        const meta = e instanceof Uncertain ? e.cause : e instanceof MetaError ? e : null;
        const attempts = item.attempts + 1;
        // erro fora da Meta (ex.: banco) pode ter vindo depois de um POST bem-sucedido
        const check = item.needs_check || e instanceof Uncertain || !meta;
        const kind = meta ? errorKindOf(meta.kind, meta.code, meta.subcode, meta.raw ?? meta.message) : "infra"; // fora da Meta: classe AdsForge Infra
        if (attempts >= MAX_ATTEMPTS) return await fail(meta?.userMessage ?? GENERIC, check, meta, kind);
        const backoff = 30_000 * 2 ** item.attempts;
        await finish({
          status: "pending", attempts,
          next_attempt_at: new Date(now().getTime() + (check ? Math.max(CHECK_DELAY_MS, backoff) : backoff)).toISOString(),
          needs_check: check,
          error: meta?.userMessage ?? GENERIC,
          error_kind: kind,
          ...detalheDoErro(meta),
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
      await finish({ status: "done", error: null, error_kind: null, needs_check: false, ...detalheDoErro() });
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
      await finish({ status: "done", fb_id: id, error: null, error_kind: null, needs_check: false, ...detalheDoErro() });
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
    await finish({ status: "done", fb_id: res.id, error: null, error_kind: null, needs_check: false, ...detalheDoErro() });
    return `done ${res.id}`;

    // segue as páginas (cursor `after`) até achar: homônimos antigos podem ocupar a primeira página
    async function lookup(edge: string) {
      // created_time da Meta vem em segundos
      const since = Math.floor(Date.parse(job.created_at) / 1000) * 1000;
      let after: string | undefined;
      for (let i = 0; i < LOOKUP_MAX_PAGES; i++) {
        const r = await g<{ data?: { id: string; name: string; created_time: string }[]; paging?: { next?: string; cursors?: { after?: string } } }>(token, edge, {
          params: { filtering: [{ field: "name", operator: "EQUAL", value: item.name }], fields: "id,name,created_time", limit: LOOKUP_PAGE_SIZE, ...(after ? { after } : {}) },
        });
        const recentes = (r.data ?? []).filter((o) => o.name === item.name && Date.parse(o.created_time) >= since);
        // nomes podem se repetir: não adota o que qualquer outro item (de qualquer lote) já usa
        const taken = await db.fbIdsTaken(recentes.map((o) => o.id));
        const livre = recentes.find((o) => !taken.includes(o.id));
        if (livre) return livre.id;
        after = r.paging?.next ? r.paging.cursors?.after : undefined;
        if (!after) return null;
      }
      // sem conferir tudo não dá para dizer que não existe: criar de novo poderia duplicar
      throw new Fail(LOOKUP_INCOMPLETO);
    }
  }

  // garante mídia + criativo; null = vídeo ainda processando (item reagendado)
  async function adParams(token: string, act: string, adsetId: string): Promise<Record<string, unknown> | null> {
    const p = item.payload as unknown as AdPayload;
    let creativeId = p.creative_fb_id;
    if (!creativeId && p.catalog) {
      creativeId = await criarCriativo(catalogSpec(p));
      item.payload = { ...item.payload, creative_fb_id: creativeId };
      await finish({ payload: item.payload });
    }
    if (!creativeId) {
      if (!p.creativeId) throw new Fail("Mídia não encontrada na biblioteca.");
      const media = await db.getMedia(p.creativeId);
      if (!media) throw new Fail("Mídia não encontrada na biblioteca.");
      let midia: Midia;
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
        // sem miniatura ainda também é "não pronto": o criativo de vídeo precisa dela
        if (vs !== "ready" || !v.picture) {
          const waits = p.video_waits ?? 0;
          if (waits >= MAX_VIDEO_WAITS) throw new Fail(VIDEO_TIMEOUT);
          // a espera do vídeo não é erro: limpa o de uma tentativa anterior para a Fila não dizer que o item aguarda o limite da Meta
          await finish({ status: "pending", next_attempt_at: new Date(now().getTime() + VIDEO_WAIT_MS).toISOString(), error: null, error_kind: null, ...detalheDoErro(), payload: { ...item.payload, video_waits: waits + 1 } });
          return null;
        }
        // capa apagada depois do getMedia do vídeo: segue com a miniatura da Meta
        const capa = media.thumbnail_media_id ? await db.getMedia(media.thumbnail_media_id) : null;
        midia = { video_id: up.fb_video_id!, picture: v.picture, ...(capa ? { imageHash: await hashDaImagem(capa) } : {}) };
      } else midia = { hash: await hashDaImagem(media) };
      creativeId = await criarCriativo(creativeSpec(p, midia));
      // guarda já: um retry do anúncio não recria o criativo
      item.payload = { ...item.payload, creative_fb_id: creativeId };
      await finish({ payload: item.payload });
    }
    return { name: item.name, adset_id: adsetId, creative: { creative_id: creativeId }, status: statusOf(item.payload) };

    // uma vez por conta (cache em media_uploads): vale para a imagem do anúncio e para a capa do vídeo
    async function hashDaImagem(m: { id: string; storage_path: string }): Promise<string> {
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

    // a criação do criativo é o único passo que leva a página: ali, recusa de permissão (ou erro que o classificador
    // rotula como permissão de página) é da página, e não deve parar a conta inteira
    async function criarCriativo(spec: Record<string, unknown>): Promise<string> {
      await own();
      try {
        return (await g<{ id: string }>(token, `${act}/adcreatives`, { method: "POST", params: { name: item.name, ...spec } })).id;
      } catch (e) {
        if (e instanceof MetaError && (e.kind === "permission" || errorKindOf(e.kind, e.code, e.subcode, e.raw ?? e.message) === "pagina_permissao")) throw new PaginaRecusada(e, p.pageId);
        throw e;
      }
    }
  }
}

// chave do wizard (passo Anúncios) -> recurso do creative_features_spec da Meta (campos do AdCreativeFeaturesSpec da v27.0)
const RECURSOS_META: Record<string, string> = {
  stickerCta: "creative_stickers", textImprovements: "text_optimizations", imageTouchUps: "image_touchups",
  dynamicDescription: "description_automation", siteExtensions: "site_extensions", relevantComments: "inline_comment",
  // enhance_cta: "Enhance CTA" do Ads Manager, na tabela de creative_features_spec de
  // developers.facebook.com/docs/marketing-api/creative/advantage-creative/get-started (exemplos na v27.0)
  // shortcut: a referência v27.0 de creative_features_spec não lista enhance_cta (só o guia): vai só quando ligado, para não derrubar os outros criativos; mandar OPT_OUT também quando a Meta confirmar a chave
  enhanceCta: "enhance_cta",
};

// Advantage+ Creative e Multi-Advertiser: o que não foi ligado vai OPT_OUT (sem o campo a Meta liga comentários relevantes,
// descrição dinâmica e multi-anunciante); item criado antes destes campos segue sem eles, como era.
// Exceção: product_extensions vai sempre OPT_OUT, inclusive em item antigo: a partir da v27.0 a Meta pode ativar sozinha a
// apresentação de produtos do catálogo ao lado da mídia, e o opt-out documentado é este enroll_status (o wizard não tem a opção)
// shortcut: productTags e videoEffects ficam no padrão da Meta: a doc não tem chave com esses nomes (chave inválida
// derruba a criação do criativo); ligar quando a Meta documentar
const recursosDe = (p: AdPayload) => ({
  degrees_of_freedom_spec: {
    creative_features_spec: {
      product_extensions: { enroll_status: "OPT_OUT" },
      ...(p.creativeFeatures ? Object.fromEntries(Object.entries(RECURSOS_META).filter(([k]) => k !== "enhanceCta" || p.creativeFeatures?.[k]).map(([k, chave]) => [chave, { enroll_status: p.creativeFeatures?.[k] ? "OPT_IN" : "OPT_OUT" }])) : {}),
    },
  },
  ...(p.multiAdvertiser !== undefined ? { contextual_multi_ads: { enroll_status: p.multiAdvertiser ? "OPT_IN" : "OPT_OUT" } } : {}),
});
const storyOf = (p: AdPayload) => ({ page_id: p.pageId, ...(p.instagramId ? { instagram_user_id: p.instagramId } : {}) });

// imageHash: capa escolhida na biblioteca, no lugar da miniatura (picture) gerada pela Meta
type Midia = { hash: string } | { video_id: string; picture?: string; imageHash?: string };

export function creativeSpec(p: AdPayload, m: Midia) {
  const t = p.texts;
  const story = storyOf(p);
  // formulário: o value leva o lead_gen_form_id (no vídeo também o link, que não tem campo próprio); app: INSTALL_MOBILE_APP com o app e a loja
  const cta = p.leadFormId ? { type: t.cta, value: { lead_gen_form_id: p.leadFormId, ...("hash" in m ? {} : { link: p.url }) } }
    : p.app ? { type: "INSTALL_MOBILE_APP", value: { application: p.app.applicationId, link: p.url } }
    : { type: t.cta, value: { link: p.url } };
  const unico = !!p.leadFormId || !!p.app; // um texto só (o expand avisa)
  const multi = !unico && (t.primaryTexts.length > 1 || t.headlines.length > 1 || t.descriptions.length > 1);
  const tags = p.urlTags && !unico ? { url_tags: p.urlTags } : {}; // parâmetros de URL não se aplicam ao formulário nem à loja do app
  const recursos = recursosDe(p);
  if (!unico && p.languages?.enabled && p.languages.translations.length > 0) {
    return {
      ...tags,
      ...recursos,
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
      ...recursos,
      object_story_spec: "hash" in m
        ? { ...story, link_data: { image_hash: m.hash, link: p.url, message, name: headline, description, call_to_action: cta } }
        : { ...story, video_data: { video_id: m.video_id, ...(m.imageHash ? { image_hash: m.imageHash } : { image_url: m.picture }), message, title: headline, link_description: description, call_to_action: cta } },
    };
  }
  const texts = (l: string[]) => (l.length ? l.map((text) => ({ text })) : undefined);
  return {
    ...tags,
    ...recursos,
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

// catálogo (guia Advantage+ Catalog Ads > Get Started): template no object_story_spec e o conjunto de produtos no criativo;
// o link costuma ser trocado pelo do produto no feed e o call_to_action vai sem value
export function catalogSpec(p: AdPayload) {
  const t = p.texts;
  return {
    ...(p.urlTags ? { url_tags: p.urlTags } : {}),
    ...recursosDe(p),
    object_story_spec: { ...storyOf(p), template_data: { link: p.url, message: t.primaryTexts[0], name: t.headlines[0], description: t.descriptions[0], call_to_action: { type: t.cta } } },
    product_set_id: p.catalog!.productSetId,
  };
}
