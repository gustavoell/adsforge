"use server";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { loadCtx } from "@/lib/bulk/ctx";
import { expand } from "@/lib/bulk/expand";
import { accountBlock } from "@/lib/bulk/plan";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import { accountToken, withAccountTokenFallback } from "@/lib/meta/account-token";
import { graph, MetaError, type GraphOpts } from "@/lib/meta/client";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { catalogSpec, creativeSpec } from "../../../../worker/process-item";
import { PREVIEW_FORMATS, previewIframe, previewParams, type PreviewFormat, type PreviewIframe } from "./preview";

export type FormatPreview = { format: PreviewFormat; label: string } & ({ ok: true; iframe: PreviewIframe } | { ok: false; error: string });
export type AdPreviewResult = { ok: true; ad: string; formats: FormatPreview[] } | { ok: false; error: string };

type AdPayload = Parameters<typeof creativeSpec>[0];
type Media = Parameters<typeof creativeSpec>[1];

const NO_PERMISSION = "Você não tem permissão para ver esta conta.";
const PAGE_NOT_ALLOWED = "Página sem permissão para anunciar.";

const metaErrorMessage = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
      : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
      : e.kind === "permission" ? `Sem permissão na Meta para anunciar com esta página ou conta: ${e.userMessage}`
      : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
      : e.userMessage
    : "Não foi possível gerar a pré-visualização.";

// same adjustment previewJob makes before the schema (forValidation in actions.ts): existing campaign name and CBO-only limits
function forValidation(c: Partial<BulkConfig>): Partial<BulkConfig> {
  if (!c || typeof c !== "object") return c;
  const ex = c.existingCampaign, b = c.budget;
  return {
    ...c,
    ...(ex?.name && c.naming && !c.naming.campaign ? { naming: { ...c.naming, campaign: ex.name } } : {}),
    ...(b && (ex?.budgetMode ?? b.mode) !== "CBO" ? { budget: { ...b, adsetSpendMin: undefined, adsetSpendMax: undefined } } : {}),
  };
}

type Call = <T>(path: string, opts?: GraphOpts) => Promise<T>;

// image: the account's hash (uploads now if not yet done); video: must be ready on Meta to have a thumbnail and, with a
// library thumbnail, carries its hash, like the worker
async function accountMedia(call: Call, act: string, accountId: string, mediaId: string, canUpload: boolean): Promise<Media | string> {
  const sb = await createClient();
  const { data: item } = await sb.from("media").select("id,kind,storage_path,status,thumbnail_media_id").eq("id", mediaId).maybeSingle();
  if (!item || item.status !== "ready") return "Mídia não encontrada ou indisponível na biblioteca.";
  const sbAdmin = admin();
  const uploaded = async (id: string) =>
    (await sbAdmin.from("media_uploads").select("fb_hash,fb_video_id").eq("media_id", id).eq("ad_account_id", accountId).maybeSingle()).data as { fb_hash: string | null; fb_video_id: string | null } | null;
  // without the record, each new preview (and the worker) would upload the same media again
  const record = async (id: string, fbHash: string | null, fbVideoId: string | null) =>
    !(await sbAdmin.from("media_uploads").upsert({ media_id: id, ad_account_id: accountId, fb_hash: fbHash, fb_video_id: fbVideoId }, { onConflict: "media_id,ad_account_id" })).error;
  const notRecorded = "Não foi possível registrar a mídia enviada à conta. Tente de novo.";
  const notUploaded = "A mídia ainda não foi enviada para esta conta e você não pode enviar mídia nela.";
  const hashOf = async (m: { id: string; storage_path: string }): Promise<{ hash: string } | string> => {
    const up = await uploaded(m.id);
    if (up?.fb_hash) return { hash: up.fb_hash };
    if (!canUpload) return notUploaded;
    const { data: blob } = await sbAdmin.storage.from("media").download(m.storage_path);
    if (!blob) return "Não foi possível baixar a imagem da biblioteca.";
    const bytes = Buffer.from(await blob.arrayBuffer()).toString("base64");
    const r = await call<{ images?: Record<string, { hash: string }> }>(`${act}/adimages`, { method: "POST", params: { bytes } });
    const hash = Object.values(r.images ?? {})[0]?.hash;
    if (!hash) return "A Meta não devolveu o hash da imagem.";
    return (await record(m.id, hash, up?.fb_video_id ?? null)) ? { hash } : notRecorded;
  };

  if (item.kind === "video") {
    const up = await uploaded(item.id);
    let fbVideoId = up?.fb_video_id ?? null;
    if (!fbVideoId) {
      if (!canUpload) return notUploaded;
      const { data: signed } = await sbAdmin.storage.from("media").createSignedUrl(item.storage_path, 3600);
      if (!signed?.signedUrl) return "Não foi possível gerar o link do vídeo para envio à Meta.";
      fbVideoId = (await call<{ id: string }>(`${act}/advideos`, { method: "POST", params: { file_url: signed.signedUrl } })).id;
      if (!(await record(item.id, up?.fb_hash ?? null, fbVideoId))) return notRecorded;
    }
    const v = await call<{ status?: string | { video_status?: string }; picture?: string }>(fbVideoId, { params: { fields: "status,picture" } });
    const vs = typeof v.status === "string" ? v.status : v.status?.video_status;
    if (vs !== "ready" || !v.picture) return "O vídeo ainda está processando na Meta. Aguarde alguns segundos e pré-visualize de novo.";
    const { data: thumbnail } = item.thumbnail_media_id
      ? await sb.from("media").select("id,storage_path").eq("id", item.thumbnail_media_id).maybeSingle()
      : { data: null };
    const h = thumbnail ? await hashOf(thumbnail) : null;
    if (typeof h === "string") return h;
    return { video_id: fbVideoId, picture: v.picture, ...(h ? { imageHash: h.hash } : {}) };
  }
  return hashOf(item);
}

// Previews the plan's 1st ad (same expand as publishing and same creative as the worker) in Feed, Stories and Reels
export async function previewAd(config: Partial<BulkConfig>): Promise<AdPreviewResult> {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  const p = bulkConfigSchema.safeParse(forValidation(config));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Configuração inválida." };
  const cfg = p.data;
  delete cfg.protection; // only changes url_tags, which don't show in the preview; the profile isn't revalidated here
  delete cfg.fx; // exchange rate only affects budget; whatever came from the client doesn't count
  delete cfg.fusoMembro;
  const accountId = cfg.accounts[0].adAccountId;
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: NO_PERMISSION };

  const sb = await createClient();
  // same state locks as the summary and publishing: archived, without connection or inactive doesn't call Meta
  const { data: account } = await sb.from("ad_accounts").select("name,connection_id,status,archived").eq("id", accountId).maybeSingle();
  const block = account ? accountBlock(account, true) : "Conta não encontrada";
  if (block) return { ok: false, error: `${account?.name ?? "Conta"}: ${block}.` };

  let ad: { name: string; payload: AdPayload };
  try {
    // timezone from the member's Settings, as in publishing: the dates in the ad name match the summary
    const { data: prefs } = await sb.from("member_settings").select("timezone").eq("user_id", me.userId).maybeSingle();
    if (prefs?.timezone) cfg.fusoMembro = prefs.timezone;
    const item = expand(cfg, await loadCtx(sb, cfg)).items.find((i) => i.level === "ad" && i.adAccountId === accountId);
    if (!item) return { ok: false, error: "O plano não tem anúncios para pré-visualizar." };
    ad = { name: item.name, payload: item.payload as unknown as AdPayload };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível montar o anúncio." };
  }

  const t = await accountToken(accountId, me, false);
  if (typeof t === "string") return { ok: false, error: t };
  const { data: page } = await sb.from("pages").select("can_advertise").eq("fb_page_id", ad.payload.pageId).eq("connection_id", t.connectionId ?? "").maybeSingle();
  if (!page?.can_advertise) return { ok: false, error: PAGE_NOT_ALLOWED };

  const act = `act_${t.fb.replace(/^act_/, "")}`;
  const call: Call = (path, opts) => withAccountTokenFallback(t, (c) => graph(c.token, path, { ...opts, appSecret: c.appSecret, proxy: c.proxy }));
  let creative: Record<string, unknown>;
  try {
    if (ad.payload.catalog) creative = catalogSpec(ad.payload);
    else {
      if (!ad.payload.creativeId) return { ok: false, error: "Mídia não encontrada na biblioteca." };
      const m = await accountMedia(call, act, accountId, ad.payload.creativeId, canAct(me.role, accountId, me.allowedAccountIds));
      if (typeof m === "string") return { ok: false, error: m };
      creative = creativeSpec(ad.payload, m);
    }
  } catch (e) {
    return { ok: false, error: metaErrorMessage(e) };
  }

  // in sequence: doesn't add a burst to the account's limit (the worker may be publishing to it)
  const formats: FormatPreview[] = [];
  for (const { format, label } of PREVIEW_FORMATS) {
    try {
      const r = await call<{ data?: { body?: unknown }[] }>(`${act}/generatepreviews`, { params: previewParams(creative, format) });
      const iframe = previewIframe(r.data?.[0]?.body);
      formats.push(iframe ? { format, label, ok: true, iframe } : { format, label, ok: false, error: "A Meta não devolveu uma prévia válida para este formato." });
    } catch (e) {
      formats.push({ format, label, ok: false, error: metaErrorMessage(e) });
    }
  }
  return { ok: true, ad: ad.name, formats };
}
