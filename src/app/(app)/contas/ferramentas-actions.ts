"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graph, MetaError } from "@/lib/meta/client";
import { reviewReasons } from "@/lib/meta/manage";
import { toMinorUnits } from "@/lib/meta/money";
import {
  buildCorrectedCreativeSpec,
  corrigirAnuncioSchema,
  extractAdCopyFromCreative,
  type AdCreativeDraft,
  type CorrigirAnuncioInput,
  type RawCreative,
  type ResolvedMedia,
} from "@/lib/meta/rejeitados";
import { accountStatusLabel } from "@/lib/meta/sync";
import {
  buildSetupChecklist, cleanupStatuses, MAX_EXEC, MAX_PREVIEW, resumoSetup, selectCleanup, volumeCap,
  type CleanupAcao, type CleanupCampaign, type CleanupFiltro, type SetupData, type SetupItem, type Volume,
} from "@/lib/meta/setup-rules";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
const uuid = z.uuid();
const fbId = z.string().regex(/^\d{5,25}$/);

const erro = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
      : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
      : e.kind === "permission" ? "O perfil desta conta não tem permissão na Meta para isso. Reconecte o perfil aceitando todas as permissões."
      : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
      : e.userMessage
    : "Falha ao falar com a Meta.";

// canView reconferido aqui; a leitura da conta em accountToken ainda passa pelo RLS
async function leitura(accountId: string) {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  if (!uuid.safeParse(accountId).success) return "Conta inválida.";
  if (!canView(me.role, accountId, me.allowedAccountIds)) return "Sem permissão nesta conta.";
  const t = await accountToken(accountId, me, false);
  return typeof t === "string" ? t : { ...t, act: `act_${t.fb.replace(/^act_/, "")}` };
}

export type AdRejeitado = {
  id: string;
  name: string;
  status: string;
  adsetId: string | null;
  campanha: string;
  conjunto: string;
  updated: string | null;
  motivos: string[];
  catalogo: boolean;
  draft: AdCreativeDraft;
};

export async function anunciosRejeitados(accountId: string): Promise<{ ok: true; act: string; ads: AdRejeitado[] } | Fail> {
  const t = await leitura(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    type Raw = {
      id: string;
      name?: string;
      effective_status?: string;
      adset_id?: string;
      campaign?: { name?: string };
      adset?: { id?: string; name?: string; promoted_object?: { product_set_id?: string } };
      creative?: RawCreative;
      ad_review_feedback?: unknown;
      issues_info?: { error_summary?: string; error_message?: string }[];
      updated_time?: string;
    };
    const r = await graph<{ data?: Raw[] }>(t.token, `${t.act}/ads`, {
      appSecret: t.appSecret,
      proxy: t.proxy,
      params: {
        // só reprovados, como a referência; "com problemas" fica no Gerenciador
        fields: "id,name,effective_status,adset_id,campaign{name},adset{id,name,promoted_object},creative{id,object_story_spec,asset_feed_spec,url_tags},ad_review_feedback,issues_info,updated_time",
        limit: 100,
        filtering: [{ field: "effective_status", operator: "IN", value: ["DISAPPROVED"] }],
      },
    });
    const ads = (r.data ?? []).map((a) => {
      const name = a.name ?? a.id;
      return {
        id: a.id,
        name,
        status: a.effective_status ?? "",
        adsetId: a.adset_id ?? a.adset?.id ?? null,
        campanha: a.campaign?.name ?? "—",
        conjunto: a.adset?.name ?? "—",
        updated: a.updated_time ?? null,
        motivos: [...reviewReasons(a.ad_review_feedback), ...(a.issues_info ?? []).map((i) => [i.error_summary, i.error_message].filter(Boolean).join(": ")).filter(Boolean)],
        catalogo: !!a.adset?.promoted_object?.product_set_id,
        draft: extractAdCopyFromCreative(name, a.creative),
      };
    });
    return { ok: true, act: t.act.slice(4), ads };
  } catch (e) {
    return { ok: false, error: erro(e) };
  }
}

export async function corrigirERepublicarAnuncio(
  input: CorrigirAnuncioInput,
): Promise<{ ok: true; adId: string; creativeId: string } | Fail> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  const parsed = corrigirAnuncioSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do anúncio inválidos." };
  }
  const d = parsed.data;
  if (!canAct(me.role, d.accountId, me.allowedAccountIds)) {
    return { ok: false, error: "Sem permissão nesta conta." };
  }
  const t = await accountToken(d.accountId, me, true);
  if (typeof t === "string") return { ok: false, error: t };

  const act = `act_${t.fb.replace(/^act_/, "")}`;
  const fb = t.fb.replace(/^act_/, "");
  let error: string | null = null;
  let newAdId = "";
  let newCreativeId = "";

  try {
    type AdMeta = {
      account_id?: string;
      adset_id?: string;
      adset?: { promoted_object?: { product_set_id?: string } };
      creative?: RawCreative;
    };
    const adObj = await graph<AdMeta>(t.token, d.adId, {
      appSecret: t.appSecret,
      proxy: t.proxy,
      params: { fields: "account_id,adset_id,adset{promoted_object},creative{id,object_story_spec,asset_feed_spec,url_tags}" },
    });
    if (String(adObj.account_id) !== fb) {
      error = "Este anúncio não pertence à conta selecionada.";
    } else if (!adObj.adset_id) {
      error = "Não foi possível identificar o conjunto (adset) deste anúncio.";
    } else if (adObj.adset?.promoted_object?.product_set_id) {
      error = "Anúncios dinâmicos de catálogo não podem ser republicados por este formulário; edite o produto no Catálogo ou no Gerenciador.";
    } else {
      const orig = extractAdCopyFromCreative(d.name, adObj.creative);
      let pageId = orig.pageId ?? undefined;
      if (!pageId && d.pageId) {
        const sb = await createClient();
        const { data: conta } = await sb.from("ad_accounts").select("connection_id").eq("id", d.accountId).maybeSingle();
        const { data: pg } = conta?.connection_id
          ? await sb.from("pages").select("fb_page_id").eq("fb_page_id", d.pageId).eq("connection_id", conta.connection_id).limit(1)
          : { data: null };
        if (pg?.length) pageId = d.pageId;
        else error = "A página selecionada não pertence à conexão desta conta.";
      }
      if (!error && !pageId) {
        error = "Não foi possível identificar a Página do Facebook deste anúncio. Selecione uma página.";
      }

      // imagem da biblioteca (do anúncio ou capa do vídeo): hash da conta, enviada por /adimages só na primeira vez
      const hashDaBiblioteca = async (m: { id: string; storage_path: string }): Promise<string | { error: string }> => {
        const sbAdmin = admin();
        const { data: upRow } = await sbAdmin
          .from("media_uploads")
          .select("fb_hash,fb_video_id")
          .eq("media_id", m.id)
          .eq("ad_account_id", d.accountId)
          .maybeSingle();
        if (upRow?.fb_hash) return upRow.fb_hash as string;
        const { data: blob, error: dlErr } = await sbAdmin.storage.from("media").download(m.storage_path);
        if (dlErr || !blob) return { error: "Não foi possível baixar a imagem da biblioteca." };
        const bytes = Buffer.from(await blob.arrayBuffer()).toString("base64");
        const upRes = await graph<{ images?: Record<string, { hash: string }> }>(t.token, `${act}/adimages`, {
          method: "POST",
          appSecret: t.appSecret,
          proxy: t.proxy,
          params: { bytes },
        });
        const hash = Object.values(upRes.images ?? {})[0]?.hash;
        if (!hash) return { error: "A Meta não devolveu o hash da imagem." };
        await sbAdmin.from("media_uploads").upsert(
          { media_id: m.id, ad_account_id: d.accountId, fb_hash: hash, fb_video_id: (upRow?.fb_video_id as string | null | undefined) ?? null },
          { onConflict: "media_id,ad_account_id" },
        );
        return hash;
      };

      let media: ResolvedMedia | null = null;
      if (!error && d.mediaId) {
        const sb = await createClient();
        const { data: item } = await sb
          .from("media")
          .select("id,kind,storage_path,status,thumbnail_media_id")
          .eq("id", d.mediaId)
          .maybeSingle();
        if (!item || item.status !== "ready") {
          error = "Mídia não encontrada ou indisponível na biblioteca.";
        } else {
          if (item.kind === "video") {
            const sbAdmin = admin();
            const { data: upRow } = await sbAdmin
              .from("media_uploads")
              .select("media_id,ad_account_id,fb_hash,fb_video_id")
              .eq("media_id", item.id)
              .eq("ad_account_id", d.accountId)
              .maybeSingle();
            const fbHash = upRow?.fb_hash as string | null | undefined;
            let fbVideoId = upRow?.fb_video_id as string | null | undefined;
            if (!fbVideoId) {
              const { data: signed, error: signErr } = await sbAdmin.storage.from("media").createSignedUrl(item.storage_path, 3600);
              if (signErr || !signed?.signedUrl) {
                error = "Não foi possível gerar o link do vídeo para envio à Meta.";
              } else {
                const upRes = await graph<{ id: string }>(t.token, `${act}/advideos`, {
                  method: "POST",
                  appSecret: t.appSecret,
                  proxy: t.proxy,
                  params: { file_url: signed.signedUrl },
                });
                fbVideoId = upRes.id;
                await sbAdmin.from("media_uploads").upsert(
                  { media_id: item.id, ad_account_id: d.accountId, fb_hash: fbHash ?? null, fb_video_id: fbVideoId },
                  { onConflict: "media_id,ad_account_id" },
                );
              }
            }
            if (!error && fbVideoId) {
              const v = await graph<{ status?: string | { video_status?: string }; picture?: string }>(t.token, fbVideoId, {
                appSecret: t.appSecret,
                proxy: t.proxy,
                params: { fields: "status,picture" },
              });
              const vs = typeof v.status === "string" ? v.status : v.status?.video_status;
              if (vs !== "ready" || !v.picture) {
                error = "O vídeo ainda está processando na Meta. Aguarde alguns segundos e clique em Corrigir e republicar novamente.";
              } else {
                // capa da biblioteca, como no worker; apagada no meio, segue com a miniatura da Meta
                const { data: capa } = item.thumbnail_media_id
                  ? await sb.from("media").select("id,storage_path").eq("id", item.thumbnail_media_id).maybeSingle()
                  : { data: null };
                const h = capa ? await hashDaBiblioteca(capa) : null;
                if (h && typeof h !== "string") error = h.error;
                else media = { kind: "video", videoId: fbVideoId, picture: v.picture, ...(h ? { imageHash: h } : {}) };
              }
            }
          } else {
            const h = await hashDaBiblioteca(item);
            if (typeof h === "string") media = { kind: "image", hash: h };
            else error = h.error;
          }
        }
      } else if (!error) {
        if (orig.originalImageHash) {
          media = { kind: "image", hash: orig.originalImageHash };
        } else if (orig.originalVideoId && orig.originalThumbnailHash) {
          media = { kind: "video", videoId: orig.originalVideoId, imageHash: orig.originalThumbnailHash };
        } else if (orig.originalVideoId) {
          let picture = orig.originalPicture;
          if (!picture) {
            const v = await graph<{ picture?: string }>(t.token, orig.originalVideoId, {
              appSecret: t.appSecret,
              proxy: t.proxy,
              params: { fields: "picture" },
            }).catch(() => ({} as { picture?: string }));
            picture = v.picture;
          }
          media = { kind: "video", videoId: orig.originalVideoId, ...(picture ? { picture } : {}) };
        } else {
          error = "Este anúncio não possui mídia reaproveitável. Escolha uma mídia da Biblioteca de Mídia.";
        }
      }

      if (!error && pageId && media) {
        const spec = buildCorrectedCreativeSpec({
          pageId,
          instagramId: orig.instagramId,
          urlTags: orig.urlTags,
          primaryText: d.primaryText,
          headline: d.headline,
          description: d.description,
          url: d.url,
          cta: d.cta,
          media,
        });
        const creative = await graph<{ id: string }>(t.token, `${act}/adcreatives`, {
          method: "POST",
          appSecret: t.appSecret,
          proxy: t.proxy,
          params: { name: d.name, ...spec },
        });
        newCreativeId = creative.id;
        // Sempre criado em PAUSED para passar pela revisão normal da Meta
        const ad = await graph<{ id: string }>(t.token, `${act}/ads`, {
          method: "POST",
          appSecret: t.appSecret,
          proxy: t.proxy,
          params: { name: d.name, adset_id: adObj.adset_id, creative: { creative_id: creative.id }, status: "PAUSED" },
        });
        newAdId = ad.id;
      }
    }
  } catch (e) {
    error = erro(e);
  }

  await logActivity({
    action: "anuncio.corrigir_republicar",
    targetType: "ad",
    targetId: newAdId || d.adId,
    result: error ? "erro" : "ok",
    detail: { accountId: d.accountId, originalAdId: d.adId, newCreativeId: newCreativeId || undefined, mediaId: d.mediaId ?? undefined, ...(error ? { error } : {}) },
  });

  if (error) return { ok: false, error };
  revalidatePath(`/contas/${d.accountId}/rejeitados`);
  return { ok: true, adId: newAdId, creativeId: newCreativeId };
}

export async function verificarSetup(accountId: string): Promise<{ ok: true; items: SetupItem[] } | Fail> {
  const t = await leitura(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const sb = await createClient();
    const { data: a } = await sb.from("ad_accounts").select("connection_id").eq("id", accountId).maybeSingle();
    const { count } = await sb.from("pages").select("id", { count: "exact", head: true }).eq("connection_id", a?.connection_id ?? "");
    const [acc, pixels] = await Promise.all([
      graph<Omit<SetupData, "pixels" | "pages">>(t.token, t.act, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "account_status,disable_reason,funding_source_details,currency,timezone_name,spend_cap,amount_spent" } }),
      // pixel sem permissão vira "não foi possível consultar", não derruba o resto
      graph<{ data?: unknown[] }>(t.token, `${t.act}/adspixels`, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "id", limit: 25 } }).then((r) => r.data?.length ?? 0).catch(() => null),
    ]);
    const items = buildSetupChecklist({ ...acc, pixels, pages: count ?? 0 });
    // guarda o resumo para a coluna Setup (canView já conferido em leitura)
    await admin().from("ad_accounts").update({ setup_status: resumoSetup(items), setup_checked_at: new Date().toISOString(), setup_pages: count ?? 0, setup_pixels: pixels }).eq("id", accountId);
    revalidatePath("/contas");
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: erro(e) };
  }
}

// ---- Limpeza (só dono) ----

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// espera curta: a action não pode ficar minutos presa no backoff do cliente Graph
const sleep = (ms: number) => pause(Math.min(ms, 2000));

const limpezaSchema = z.object({
  accountId: z.uuid(),
  filtro: z.enum(["pausadas", "sem_entrega", "exceto_ativas"]),
  acao: z.enum(["ARCHIVED", "DELETED"]),
  dias: z.number().int().min(1).max(3650).nullable(),
});

async function dono(accountId: string) {
  const me = await requireMember();
  if (me.role !== "dono") return "Só o dono pode fazer limpeza.";
  if (!uuid.safeParse(accountId).success) return "Conta inválida.";
  const t = await accountToken(accountId, me, true);
  return typeof t === "string" ? t : { ...t, act: `act_${t.fb.replace(/^act_/, "")}` };
}

export async function previaLimpeza(input: { accountId: string; filtro: CleanupFiltro; acao: CleanupAcao; dias: number | null }): Promise<{ ok: true; campanhas: CleanupCampaign[]; maisQue: boolean } | Fail> {
  const p = limpezaSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Filtros inválidos." };
  const t = await dono(p.data.accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const out: CleanupCampaign[] = [];
    let after: string | undefined;
    // paginação por cursor até o teto (graphPaged não tem teto)
    do {
      const r = await graph<{ data?: CleanupCampaign[]; paging?: { cursors?: { after?: string }; next?: string } }>(t.token, `${t.act}/campaigns`, {
        appSecret: t.appSecret, proxy: t.proxy, sleep,
        params: { fields: "id,name,effective_status,created_time", limit: 100, after, filtering: [{ field: "effective_status", operator: "IN", value: cleanupStatuses(p.data.filtro, p.data.acao) }] },
      });
      out.push(...(r.data ?? []));
      after = r.paging?.next ? r.paging.cursors?.after : undefined;
    } while (after && out.length < MAX_PREVIEW + 1);
    const campanhas = selectCleanup(out, p.data);
    return { ok: true, campanhas, maisQue: out.length > MAX_PREVIEW };
  } catch (e) {
    return { ok: false, error: erro(e) };
  }
}

export type LimpezaRes = { ok: true; feitas: number; puladas: number; erros: number; restantes: number; parou: string | null } | Fail;


export async function executarLimpeza(accountId: string, acao: CleanupAcao, ids: string[]): Promise<LimpezaRes> {
  const p = z.object({ accountId: z.uuid(), acao: z.enum(["ARCHIVED", "DELETED"]), ids: z.array(fbId).min(1).max(MAX_PREVIEW) }).safeParse({ accountId, acao, ids });
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const t = await dono(p.data.accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const fb = t.act.slice(4);
  const unicos = [...new Set(p.data.ids)];
  const lote = unicos.slice(0, MAX_EXEC);
  const permitidos = new Set(cleanupStatuses("exceto_ativas", p.data.acao));
  let feitas = 0, puladas = 0, erros = 0, parou: string | null = null, i = 0;
  for (; i < lote.length; i++) {
    const id = lote[i];
    try {
      // rebusca: confere que é campanha desta conta e não está ativa agora
      const c = await graph<{ account_id?: string; objective?: string; effective_status?: string }>(t.token, id, { appSecret: t.appSecret, proxy: t.proxy, sleep, params: { fields: "account_id,objective,effective_status" } });
      // lista permitida (não só "não ativa"): status que surgir depois, como em revisão, fica de fora
      if (String(c.account_id) !== fb || !c.objective || !permitidos.has(c.effective_status ?? "")) { puladas++; continue; }
      await graph(t.token, id, { method: "POST", appSecret: t.appSecret, proxy: t.proxy, sleep, params: { status: p.data.acao } });
      feitas++;
      await pause(300);
    } catch (e) {
      if (e instanceof MetaError && (e.kind === "rate_limit" || e.kind === "auth")) { parou = erro(e); break; }
      erros++;
    }
  }
  const restantes = unicos.length - i;
  await logActivity({
    action: "conta.limpeza", targetType: "ad_account", targetId: p.data.accountId, result: erros || parou ? "erro" : "ok",
    detail: { acao: p.data.acao === "DELETED" ? "excluir" : "arquivar", total: unicos.length, feitas, puladas, erros, ...(parou ? { parou } : {}) },
  });
  revalidatePath("/contas");
  return { ok: true, feitas, puladas, erros, restantes, parou };
}

export type Metricas = { impressoes: number; alcance: number; cliques: number; investimento: number; ctr: number; cpc: number };

// janela "Detalhes da conta", aba Métricas: totais dos últimos 30 dias (uma chamada de insights)
export async function metricasConta(accountId: string): Promise<{ ok: true; m: Metricas } | Fail> {
  const t = await leitura(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data?: Record<string, string>[] }>(t.token, `${t.act}/insights`, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "impressions,reach,clicks,spend,ctr,cpc", date_preset: "last_30d" } });
    const d = r.data?.[0] ?? {};
    const n = (k: string) => Number(d[k]) || 0;
    return { ok: true, m: { impressoes: n("impressions"), alcance: n("reach"), cliques: n("clicks"), investimento: n("spend"), ctr: n("ctr"), cpc: n("cpc") } };
  } catch (e) {
    return { ok: false, error: erro(e) };
  }
}

// menu ⋯ › Sincronizar: relê só esta conta na Meta (status, gasto, saldo, pagamento)
export async function sincronizarConta(accountId: string): Promise<{ ok: true } | Fail> {
  const me = await requireMember();
  if (me.role !== "dono") return { ok: false, error: "Sem permissão." };
  const t = await leitura(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const a = await graph<{ name?: string; currency?: string; timezone_name?: string; account_status?: number; amount_spent?: string; balance?: string; funding_source_details?: { display_string?: string }; business?: { id?: string } }>(
      t.token, t.act, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "name,currency,timezone_name,account_status,amount_spent,balance,funding_source_details,business{id}" } },
    );
    const num = (s?: string) => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));
    // gasto de hoje/ontem e criação da BM são só exibição: falha (menos token) vira null e não derruba a sincronização
    const tolera = <T>(p: Promise<T>) => p.catch((e) => { if (e instanceof MetaError && e.kind !== "auth") return null; throw e; });
    const gasto = (preset: "today" | "yesterday") =>
      tolera(graph<{ data?: { spend?: string }[] }>(t.token, `${t.act}/insights`, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "spend", date_preset: preset } }))
        .then((r) => (r ? toMinorUnits(Number(r.data?.[0]?.spend ?? 0) || 0, a.currency ?? "BRL") : null));
    const bmId = a.business?.id ?? null;
    const [hoje, ontem, bm] = await Promise.all([
      gasto("today"), gasto("yesterday"),
      bmId ? tolera(graph<{ created_time?: string }>(t.token, bmId, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "created_time" } })) : null,
    ]);
    const now = new Date().toISOString();
    const { error } = await admin().from("ad_accounts").update({
      name: a.name ?? undefined, currency: a.currency ?? null, timezone: a.timezone_name ?? null, status: accountStatusLabel(a.account_status),
      amount_spent: num(a.amount_spent), balance: num(a.balance), payment_state: a.funding_source_details?.display_string ?? null, last_sync_at: now,
      spend_today: hoje, spend_yesterday: ontem, spend_read_at: hoje !== null || ontem !== null ? now : null,
      fb_business_id: bmId, bm_created_at: bm?.created_time ?? null,
    }).eq("id", accountId);
    await logActivity({ action: "conta.sincronizar", targetType: "ad_account", targetId: accountId, result: error ? "erro" : "ok" });
    if (error) return { ok: false, error: "Não foi possível salvar." };
    revalidatePath("/contas");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: erro(e) };
  }
}

// Histórico de volume (aba de Detalhes e página): só banco, sem chamar a Meta; o RLS do usuário vale na conta e nos bulk_items
export async function volumeConta(accountId: string): Promise<{ ok: true; v: Volume } | Fail> {
  const me = await requireMember();
  if (!uuid.safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: "Sem permissão nesta conta." };
  const sb = await createClient();
  const [conta, vol] = await Promise.all([
    sb.from("ad_accounts").select("bm_created_at").eq("id", accountId).maybeSingle(),
    sb.rpc("account_volume", { p_account: accountId }),
  ]);
  if (conta.error || vol.error || !conta.data) return { ok: false, error: "Não foi possível carregar o histórico de volume desta conta." };
  const r = ((vol.data ?? []) as { pico: number | null; pico_dia: string | null; ultimo_upload: string | null }[])[0];
  return { ok: true, v: volumeCap({ pico: r?.pico ?? 0, picoDia: r?.pico_dia ?? null, ultimoUpload: r?.ultimo_upload ?? null, bmCreatedAt: (conta.data.bm_created_at as string | null) ?? null, agora: new Date() }) };
}
