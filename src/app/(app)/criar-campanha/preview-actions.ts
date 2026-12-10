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
import { FORMATOS_PREVIA, iframeDaPrevia, previaParams, type FormatoPrevia, type IframePrevia } from "./previa";

export type PreviaFormato = { formato: FormatoPrevia; rotulo: string } & ({ ok: true; iframe: IframePrevia } | { ok: false; error: string });
export type PreviaAnuncio = { ok: true; anuncio: string; formatos: PreviaFormato[] } | { ok: false; error: string };

type AdPayload = Parameters<typeof creativeSpec>[0];
type Midia = Parameters<typeof creativeSpec>[1];

const SEM_PERMISSAO = "Você não tem permissão para ver esta conta.";
const SEM_PAGINA = "Página sem permissão para anunciar.";

const erroMeta = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
      : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
      : e.kind === "permission" ? `Sem permissão na Meta para anunciar com esta página ou conta: ${e.userMessage}`
      : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
      : e.userMessage
    : "Não foi possível gerar a pré-visualização.";

// mesmo ajuste que o previewJob faz antes do schema (paraValidar em actions.ts): nome da campanha existente e limites só de CBO
function paraValidar(c: Partial<BulkConfig>): Partial<BulkConfig> {
  if (!c || typeof c !== "object") return c;
  const ex = c.existingCampaign, b = c.budget;
  return {
    ...c,
    ...(ex?.name && c.naming && !c.naming.campaign ? { naming: { ...c.naming, campaign: ex.name } } : {}),
    ...(b && (ex?.budgetMode ?? b.mode) !== "CBO" ? { budget: { ...b, adsetSpendMin: undefined, adsetSpendMax: undefined } } : {}),
  };
}

type Chamar = <T>(path: string, opts?: GraphOpts) => Promise<T>;

// imagem: hash da conta (envia agora se ainda não foi); vídeo: precisa estar pronto na Meta para ter miniatura e, com capa
// na biblioteca, leva o hash dela, como o worker
async function midiaDaConta(chamar: Chamar, act: string, accountId: string, mediaId: string, podeEnviar: boolean): Promise<Midia | string> {
  const sb = await createClient();
  const { data: item } = await sb.from("media").select("id,kind,storage_path,status,thumbnail_media_id").eq("id", mediaId).maybeSingle();
  if (!item || item.status !== "ready") return "Mídia não encontrada ou indisponível na biblioteca.";
  const sbAdmin = admin();
  const enviada = async (id: string) =>
    (await sbAdmin.from("media_uploads").select("fb_hash,fb_video_id").eq("media_id", id).eq("ad_account_id", accountId).maybeSingle()).data as { fb_hash: string | null; fb_video_id: string | null } | null;
  // sem o registro, cada nova prévia (e o worker) enviaria a mesma mídia de novo
  const guardar = async (id: string, fbHash: string | null, fbVideoId: string | null) =>
    !(await sbAdmin.from("media_uploads").upsert({ media_id: id, ad_account_id: accountId, fb_hash: fbHash, fb_video_id: fbVideoId }, { onConflict: "media_id,ad_account_id" })).error;
  const naoGuardou = "Não foi possível registrar a mídia enviada à conta. Tente de novo.";
  const semEnvio = "A mídia ainda não foi enviada para esta conta e você não pode enviar mídia nela.";
  const hashDe = async (m: { id: string; storage_path: string }): Promise<{ hash: string } | string> => {
    const up = await enviada(m.id);
    if (up?.fb_hash) return { hash: up.fb_hash };
    if (!podeEnviar) return semEnvio;
    const { data: blob } = await sbAdmin.storage.from("media").download(m.storage_path);
    if (!blob) return "Não foi possível baixar a imagem da biblioteca.";
    const bytes = Buffer.from(await blob.arrayBuffer()).toString("base64");
    const r = await chamar<{ images?: Record<string, { hash: string }> }>(`${act}/adimages`, { method: "POST", params: { bytes } });
    const hash = Object.values(r.images ?? {})[0]?.hash;
    if (!hash) return "A Meta não devolveu o hash da imagem.";
    return (await guardar(m.id, hash, up?.fb_video_id ?? null)) ? { hash } : naoGuardou;
  };

  if (item.kind === "video") {
    const up = await enviada(item.id);
    let fbVideoId = up?.fb_video_id ?? null;
    if (!fbVideoId) {
      if (!podeEnviar) return semEnvio;
      const { data: signed } = await sbAdmin.storage.from("media").createSignedUrl(item.storage_path, 3600);
      if (!signed?.signedUrl) return "Não foi possível gerar o link do vídeo para envio à Meta.";
      fbVideoId = (await chamar<{ id: string }>(`${act}/advideos`, { method: "POST", params: { file_url: signed.signedUrl } })).id;
      if (!(await guardar(item.id, up?.fb_hash ?? null, fbVideoId))) return naoGuardou;
    }
    const v = await chamar<{ status?: string | { video_status?: string }; picture?: string }>(fbVideoId, { params: { fields: "status,picture" } });
    const vs = typeof v.status === "string" ? v.status : v.status?.video_status;
    if (vs !== "ready" || !v.picture) return "O vídeo ainda está processando na Meta. Aguarde alguns segundos e pré-visualize de novo.";
    const { data: capa } = item.thumbnail_media_id
      ? await sb.from("media").select("id,storage_path").eq("id", item.thumbnail_media_id).maybeSingle()
      : { data: null };
    const h = capa ? await hashDe(capa) : null;
    if (typeof h === "string") return h;
    return { video_id: fbVideoId, picture: v.picture, ...(h ? { imageHash: h.hash } : {}) };
  }
  return hashDe(item);
}

// Pré-visualiza o 1º anúncio do plano (mesmo expand do publicar e mesmo criativo do worker) em Feed, Stories e Reels
export async function previaAnuncio(config: Partial<BulkConfig>): Promise<PreviaAnuncio> {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  const p = bulkConfigSchema.safeParse(paraValidar(config));
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Configuração inválida." };
  const cfg = p.data;
  delete cfg.protection; // só muda url_tags, que não aparecem na prévia; o perfil não é revalidado aqui
  delete cfg.fx; // câmbio só mexe em orçamento; o que viesse do cliente não vale
  delete cfg.fusoMembro;
  const accountId = cfg.accounts[0].adAccountId;
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: SEM_PERMISSAO };

  const sb = await createClient();
  // mesmas travas de estado do resumo e do publicar: arquivada, sem conexão ou inativa não chama a Meta
  const { data: conta } = await sb.from("ad_accounts").select("name,connection_id,status,archived").eq("id", accountId).maybeSingle();
  const bloqueio = conta ? accountBlock(conta, true) : "Conta não encontrada";
  if (bloqueio) return { ok: false, error: `${conta?.name ?? "Conta"}: ${bloqueio}.` };

  let ad: { name: string; payload: AdPayload };
  try {
    // fuso das Configurações do membro, como no publicar: as datas do nome do anúncio batem com o resumo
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
  const { data: pagina } = await sb.from("pages").select("can_advertise").eq("fb_page_id", ad.payload.pageId).eq("connection_id", t.connectionId ?? "").maybeSingle();
  if (!pagina?.can_advertise) return { ok: false, error: SEM_PAGINA };

  const act = `act_${t.fb.replace(/^act_/, "")}`;
  const chamar: Chamar = (path, opts) => withAccountTokenFallback(t, (c) => graph(c.token, path, { ...opts, appSecret: c.appSecret, proxy: c.proxy }));
  let creative: Record<string, unknown>;
  try {
    if (ad.payload.catalog) creative = catalogSpec(ad.payload);
    else {
      if (!ad.payload.creativeId) return { ok: false, error: "Mídia não encontrada na biblioteca." };
      const m = await midiaDaConta(chamar, act, accountId, ad.payload.creativeId, canAct(me.role, accountId, me.allowedAccountIds));
      if (typeof m === "string") return { ok: false, error: m };
      creative = creativeSpec(ad.payload, m);
    }
  } catch (e) {
    return { ok: false, error: erroMeta(e) };
  }

  // em sequência: não soma rajada ao limite da conta (o worker pode estar publicando nela)
  const formatos: PreviaFormato[] = [];
  for (const { formato, rotulo } of FORMATOS_PREVIA) {
    try {
      const r = await chamar<{ data?: { body?: unknown }[] }>(`${act}/generatepreviews`, { params: previaParams(creative, formato) });
      const iframe = iframeDaPrevia(r.data?.[0]?.body);
      formatos.push(iframe ? { formato, rotulo, ok: true, iframe } : { formato, rotulo, ok: false, error: "A Meta não devolveu uma prévia válida para este formato." });
    } catch (e) {
      formatos.push({ formato, rotulo, ok: false, error: erroMeta(e) });
    }
  }
  return { ok: true, anuncio: ad.name, formatos };
}
