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
  fixAdSchema,
  extractAdCopyFromCreative,
  type AdCreativeDraft,
  type FixAdInput,
  type RawCreative,
  type ResolvedMedia,
} from "@/lib/meta/rejected";
import { accountStatusLabel } from "@/lib/meta/sync";
import {
  buildSetupChecklist, cleanupStatuses, MAX_EXEC, MAX_PREVIEW, summarizeSetup, selectCleanup, volumeCap,
  type CleanupAction, type CleanupCampaign, type CleanupFilter, type SetupData, type SetupItem, type Volume,
} from "@/lib/meta/setup-rules";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
const uuid = z.uuid();
const fbId = z.string().regex(/^\d{5,25}$/);

const friendlyMetaError = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
      : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
      : e.kind === "permission" ? "O perfil desta conta não tem permissão na Meta para isso. Reconecte o perfil aceitando todas as permissões."
      : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
      : e.userMessage
    : "Falha ao falar com a Meta.";

// canView re-checked here; reading the account in accountToken still goes through RLS
async function reading(accountId: string) {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  if (!uuid.safeParse(accountId).success) return "Conta inválida.";
  if (!canView(me.role, accountId, me.allowedAccountIds)) return "Sem permissão nesta conta.";
  const t = await accountToken(accountId, me, false);
  return typeof t === "string" ? t : { ...t, act: `act_${t.fb.replace(/^act_/, "")}` };
}

export type RejectedAd = {
  id: string;
  name: string;
  status: string;
  adsetId: string | null;
  campaign: string;
  adSet: string;
  updated: string | null;
  reasons: string[];
  catalog: boolean;
  draft: AdCreativeDraft;
};

export async function rejectedAds(accountId: string): Promise<{ ok: true; act: string; ads: RejectedAd[] } | Fail> {
  const t = await reading(accountId);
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
        // rejected only, like the reference; "with issues" stays in Ads Manager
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
        campaign: a.campaign?.name ?? "—",
        adSet: a.adset?.name ?? "—",
        updated: a.updated_time ?? null,
        reasons: [...reviewReasons(a.ad_review_feedback), ...(a.issues_info ?? []).map((i) => [i.error_summary, i.error_message].filter(Boolean).join(": ")).filter(Boolean)],
        catalog: !!a.adset?.promoted_object?.product_set_id,
        draft: extractAdCopyFromCreative(name, a.creative),
      };
    });
    return { ok: true, act: t.act.slice(4), ads };
  } catch (e) {
    return { ok: false, error: friendlyMetaError(e) };
  }
}

export async function fixAndRepublishAd(
  input: FixAdInput,
): Promise<{ ok: true; adId: string; creativeId: string } | Fail> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  const parsed = fixAdSchema.safeParse(input);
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
        const { data: account } = await sb.from("ad_accounts").select("connection_id").eq("id", d.accountId).maybeSingle();
        const { data: pg } = account?.connection_id
          ? await sb.from("pages").select("fb_page_id").eq("fb_page_id", d.pageId).eq("connection_id", account.connection_id).limit(1)
          : { data: null };
        if (pg?.length) pageId = d.pageId;
        else error = "A página selecionada não pertence à conexão desta conta.";
      }
      if (!error && !pageId) {
        error = "Não foi possível identificar a Página do Facebook deste anúncio. Selecione uma página.";
      }

      // library image (from the ad or the video thumbnail): account hash, uploaded via /adimages only the first time
      const libraryHash = async (m: { id: string; storage_path: string }): Promise<string | { error: string }> => {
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
                // library thumbnail, as in the worker; if deleted midway, falls back to Meta's thumbnail
                const { data: thumbnail } = item.thumbnail_media_id
                  ? await sb.from("media").select("id,storage_path").eq("id", item.thumbnail_media_id).maybeSingle()
                  : { data: null };
                const h = thumbnail ? await libraryHash(thumbnail) : null;
                if (h && typeof h !== "string") error = h.error;
                else media = { kind: "video", videoId: fbVideoId, picture: v.picture, ...(h ? { imageHash: h } : {}) };
              }
            }
          } else {
            const h = await libraryHash(item);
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
        // Always created as PAUSED to go through Meta's normal review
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
    error = friendlyMetaError(e);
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

export async function checkSetup(accountId: string): Promise<{ ok: true; items: SetupItem[] } | Fail> {
  const t = await reading(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const sb = await createClient();
    const { data: a } = await sb.from("ad_accounts").select("connection_id").eq("id", accountId).maybeSingle();
    const { count } = await sb.from("pages").select("id", { count: "exact", head: true }).eq("connection_id", a?.connection_id ?? "");
    const [acc, pixels] = await Promise.all([
      graph<Omit<SetupData, "pixels" | "pages">>(t.token, t.act, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "account_status,disable_reason,funding_source_details,currency,timezone_name,spend_cap,amount_spent" } }),
      // a pixel without permission becomes "não foi possível consultar", it does not break the rest
      graph<{ data?: unknown[] }>(t.token, `${t.act}/adspixels`, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "id", limit: 25 } }).then((r) => r.data?.length ?? 0).catch(() => null),
    ]);
    const items = buildSetupChecklist({ ...acc, pixels, pages: count ?? 0 });
    // stores the summary for the Setup column (canView already checked on read)
    await admin().from("ad_accounts").update({ setup_status: summarizeSetup(items), setup_checked_at: new Date().toISOString(), setup_pages: count ?? 0, setup_pixels: pixels }).eq("id", accountId);
    revalidatePath("/contas");
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: friendlyMetaError(e) };
  }
}

// ---- Cleanup (owner only) ----

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// short wait: the action cannot stay stuck for minutes in the Graph client's backoff
const sleep = (ms: number) => pause(Math.min(ms, 2000));

const cleanupSchema = z.object({
  accountId: z.uuid(),
  filter: z.enum(["pausadas", "sem_entrega", "exceto_ativas"]),
  action: z.enum(["ARCHIVED", "DELETED"]),
  days: z.number().int().min(1).max(3650).nullable(),
});

async function owner(accountId: string) {
  const me = await requireMember();
  if (me.role !== "dono") return "Só o dono pode fazer limpeza.";
  if (!uuid.safeParse(accountId).success) return "Conta inválida.";
  const t = await accountToken(accountId, me, true);
  return typeof t === "string" ? t : { ...t, act: `act_${t.fb.replace(/^act_/, "")}` };
}

export async function previewCleanup(input: { accountId: string; filter: CleanupFilter; action: CleanupAction; days: number | null }): Promise<{ ok: true; campaigns: CleanupCampaign[]; hasMore: boolean } | Fail> {
  const p = cleanupSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Filtros inválidos." };
  const t = await owner(p.data.accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const out: CleanupCampaign[] = [];
    let after: string | undefined;
    // cursor pagination up to the cap (graphPaged has no cap)
    do {
      const r = await graph<{ data?: CleanupCampaign[]; paging?: { cursors?: { after?: string }; next?: string } }>(t.token, `${t.act}/campaigns`, {
        appSecret: t.appSecret, proxy: t.proxy, sleep,
        params: { fields: "id,name,effective_status,created_time", limit: 100, after, filtering: [{ field: "effective_status", operator: "IN", value: cleanupStatuses(p.data.filter, p.data.action) }] },
      });
      out.push(...(r.data ?? []));
      after = r.paging?.next ? r.paging.cursors?.after : undefined;
    } while (after && out.length < MAX_PREVIEW + 1);
    const campaigns = selectCleanup(out, p.data);
    return { ok: true, campaigns, hasMore: out.length > MAX_PREVIEW };
  } catch (e) {
    return { ok: false, error: friendlyMetaError(e) };
  }
}

export type CleanupRes = { ok: true; done: number; skipped: number; errors: number; remaining: number; stoppedReason: string | null } | Fail;


export async function runCleanup(accountId: string, action: CleanupAction, ids: string[]): Promise<CleanupRes> {
  const p = z.object({ accountId: z.uuid(), action: z.enum(["ARCHIVED", "DELETED"]), ids: z.array(fbId).min(1).max(MAX_PREVIEW) }).safeParse({ accountId, action, ids });
  if (!p.success) return { ok: false, error: "Seleção inválida." };
  const t = await owner(p.data.accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const fb = t.act.slice(4);
  const unique = [...new Set(p.data.ids)];
  const job = unique.slice(0, MAX_EXEC);
  const allowed = new Set(cleanupStatuses("exceto_ativas", p.data.action));
  let done = 0, skipped = 0, errors = 0, stopped: string | null = null, i = 0;
  for (; i < job.length; i++) {
    const id = job[i];
    try {
      // refetch: confirms it is a campaign of this account and is not active now
      const c = await graph<{ account_id?: string; objective?: string; effective_status?: string }>(t.token, id, { appSecret: t.appSecret, proxy: t.proxy, sleep, params: { fields: "account_id,objective,effective_status" } });
      // allowlist (not just "not active"): a status that shows up later, such as in review, stays out
      if (String(c.account_id) !== fb || !c.objective || !allowed.has(c.effective_status ?? "")) { skipped++; continue; }
      await graph(t.token, id, { method: "POST", appSecret: t.appSecret, proxy: t.proxy, sleep, params: { status: p.data.action } });
      done++;
      await pause(300);
    } catch (e) {
      if (e instanceof MetaError && (e.kind === "rate_limit" || e.kind === "auth")) { stopped = friendlyMetaError(e); break; }
      errors++;
    }
  }
  const remaining = unique.length - i;
  await logActivity({
    action: "conta.limpeza", targetType: "ad_account", targetId: p.data.accountId, result: errors || stopped ? "erro" : "ok",
    detail: { acao: p.data.action === "DELETED" ? "excluir" : "arquivar", total: unique.length, feitas: done, puladas: skipped, erros: errors, ...(stopped ? { parou: stopped } : {}) },
  });
  revalidatePath("/contas");
  return { ok: true, done, skipped, errors, remaining, stoppedReason: stopped };
}

export type AccountMetrics = { impressions: number; reach: number; clicks: number; spend: number; ctr: number; cpc: number };

// "Detalhes da conta" dialog, Métricas tab: totals for the last 30 days (one insights call)
export async function accountMetrics(accountId: string): Promise<{ ok: true; m: AccountMetrics } | Fail> {
  const t = await reading(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data?: Record<string, string>[] }>(t.token, `${t.act}/insights`, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "impressions,reach,clicks,spend,ctr,cpc", date_preset: "last_30d" } });
    const d = r.data?.[0] ?? {};
    const n = (k: string) => Number(d[k]) || 0;
    return { ok: true, m: { impressions: n("impressions"), reach: n("reach"), clicks: n("clicks"), spend: n("spend"), ctr: n("ctr"), cpc: n("cpc") } };
  } catch (e) {
    return { ok: false, error: friendlyMetaError(e) };
  }
}

// ⋯ menu › Sync: re-reads only this account on Meta (status, spend, balance, payment)
export async function syncAccount(accountId: string): Promise<{ ok: true } | Fail> {
  const me = await requireMember();
  if (me.role !== "dono") return { ok: false, error: "Sem permissão." };
  const t = await reading(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const a = await graph<{ name?: string; currency?: string; timezone_name?: string; account_status?: number; amount_spent?: string; balance?: string; funding_source_details?: { display_string?: string }; business?: { id?: string } }>(
      t.token, t.act, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "name,currency,timezone_name,account_status,amount_spent,balance,funding_source_details,business{id}" } },
    );
    const num = (s?: string) => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));
    // today's/yesterday's spend and BM creation are display only: a failure (except token) becomes null and does not break the sync
    const tolerate = <T>(p: Promise<T>) => p.catch((e) => { if (e instanceof MetaError && e.kind !== "auth") return null; throw e; });
    const spend = (preset: "today" | "yesterday") =>
      tolerate(graph<{ data?: { spend?: string }[] }>(t.token, `${t.act}/insights`, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "spend", date_preset: preset } }))
        .then((r) => (r ? toMinorUnits(Number(r.data?.[0]?.spend ?? 0) || 0, a.currency ?? "BRL") : null));
    const bmId = a.business?.id ?? null;
    const [today, yesterday, bm] = await Promise.all([
      spend("today"), spend("yesterday"),
      bmId ? tolerate(graph<{ created_time?: string }>(t.token, bmId, { appSecret: t.appSecret, proxy: t.proxy, params: { fields: "created_time" } })) : null,
    ]);
    const now = new Date().toISOString();
    const { error } = await admin().from("ad_accounts").update({
      name: a.name ?? undefined, currency: a.currency ?? null, timezone: a.timezone_name ?? null, status: accountStatusLabel(a.account_status),
      amount_spent: num(a.amount_spent), balance: num(a.balance), payment_state: a.funding_source_details?.display_string ?? null, last_sync_at: now,
      spend_today: today, spend_yesterday: yesterday, spend_read_at: today !== null || yesterday !== null ? now : null,
      fb_business_id: bmId, bm_created_at: bm?.created_time ?? null,
    }).eq("id", accountId);
    await logActivity({ action: "conta.sincronizar", targetType: "ad_account", targetId: accountId, result: error ? "erro" : "ok" });
    if (error) return { ok: false, error: "Não foi possível salvar." };
    revalidatePath("/contas");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: friendlyMetaError(e) };
  }
}

// Volume history (Details tab and page): database only, no Meta call; the user's RLS applies to the account and to bulk_items
export async function accountVolume(accountId: string): Promise<{ ok: true; v: Volume } | Fail> {
  const me = await requireMember();
  if (!uuid.safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: "Sem permissão nesta conta." };
  const sb = await createClient();
  const [account, vol] = await Promise.all([
    sb.from("ad_accounts").select("bm_created_at").eq("id", accountId).maybeSingle(),
    sb.rpc("account_volume", { p_account: accountId }),
  ]);
  if (account.error || vol.error || !account.data) return { ok: false, error: "Não foi possível carregar o histórico de volume desta conta." };
  const r = ((vol.data ?? []) as { pico: number | null; pico_dia: string | null; ultimo_upload: string | null }[])[0];
  return { ok: true, v: volumeCap({ peak: r?.pico ?? 0, peakDay: r?.pico_dia ?? null, lastUpload: r?.ultimo_upload ?? null, bmCreatedAt: (account.data.bm_created_at as string | null) ?? null, now: new Date() }) };
}
