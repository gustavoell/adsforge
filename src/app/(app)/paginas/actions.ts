"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken, withAccountTokenFallback } from "@/lib/meta/account-token";
import { ADS_VOLUME_FIELDS, aggregateVolume, type AdsVolumeRow } from "@/lib/meta/ads-volume";
import { graphPaged } from "@/lib/meta/client";
import { metaErrorMessage } from "@/lib/meta/errors";
import { createPagePool, deletePagePool, setPagesBlacklist, updatePagePool } from "@/lib/page-pools";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Res = { ok: true; deleted: number } | { ok: false; error: string };

const NO_PERMISSION = "Sem permissão para alterar páginas ou pools.";

async function getWriter() {
  const me = await requireMember();
  return me.role === "visualizador" ? null : me;
}

// "Deletar Todas": removes the pages stored for the chosen profiles (only in AdsForge, without calling Meta).
// Nothing references pages by key; the next "Buscar via API" brings back the ones the profile can still access
export async function deletePages(connectionIds: string[]): Promise<Res> {
  const m = await requireMember();
  if (m.role !== "dono") return { ok: false, error: "Sem permissão" };
  const ids = z.array(z.uuid()).min(1).max(500).safeParse(connectionIds);
  if (!ids.success) return { ok: false, error: "Perfis inválidos." };
  const { error, count } = await admin().from("pages").delete({ count: "exact" }).in("connection_id", ids.data);
  await logActivity({ action: "paginas.apagar", targetType: "connection", result: error ? "erro" : "ok", detail: { perfis: ids.data.length, apagadas: count ?? 0 } });
  if (error) return { ok: false, error: "Não foi possível remover as páginas." };
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return { ok: true, deleted: count ?? 0 };
}

// "Aptas na conta" filter: Facebook ids of the pages the account can use in ads, read live from Meta (token stays here)
export async function eligiblePages(accountId: string): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: "Sem permissão nesta conta." };
  const t = await accountToken(accountId, me, false);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graphPaged<{ id: string }>(t.token, `act_${t.fb.replace(/^act_/, "")}/promote_pages`, { fields: "id", limit: 100 }, { appSecret: t.appSecret, proxy: t.proxy });
    return { ok: true, ids: r.map((p) => p.id) };
  } catch (e) {
    return { ok: false, error: metaErrorMessage(e, "Não foi possível ler as páginas da conta.") };
  }
}

// "Sincronizar Slots": ad usage and limit per page, read from each account on Meta (ads_volume) and stored in pages.
// A page no account listed keeps its previous value (the sync date shows when it was read)
export async function syncSlots(): Promise<{ ok: true; pages: number; warnings: string[] } | { ok: false; error: string }> {
  const me = await requireMember();
  if (me.role !== "dono") return { ok: false, error: "Sem permissão" };
  const { data: accounts, error } = await (await createClient()).from("ad_accounts").select("id,name,nickname")
    .eq("archived", false).not("connection_id", "is", null).order("name");
  if (error) return { ok: false, error: "Não foi possível ler as contas." };
  if (!accounts?.length) return { ok: false, error: "Nenhuma conta conectada para consultar." };

  const responses: AdsVolumeRow[][] = [];
  const warnings: string[] = [];
  // one account at a time, as in syncAllAccounts: the Graph client's pacing and backoff apply per call
  for (const c of accounts) {
    const name = (c.nickname || c.name) as string;
    const t = await accountToken(c.id as string, me, false);
    if (typeof t === "string") { warnings.push(`${name}: ${t}`); continue; }
    try {
      responses.push(await withAccountTokenFallback(t, (cred) => graphPaged<AdsVolumeRow>(
        cred.token, `act_${t.fb.replace(/^act_/, "")}/ads_volume`,
        { show_breakdown_by_actor: true, fields: ADS_VOLUME_FIELDS, limit: 100 },
        { appSecret: cred.appSecret, proxy: cred.proxy },
      )));
    } catch (e) {
      warnings.push(`${name}: ${metaErrorMessage(e, "Não foi possível ler o volume de anúncios.")}`);
    }
  }
  const log = (savedPages: number, failures: number) => logActivity({
    action: "paginas.sincronizar_slots", targetType: "page", result: failures || !responses.length ? "erro" : "ok",
    detail: { contas: accounts.length, contas_com_erro: warnings.length, paginas: savedPages, falhas: failures },
  });
  if (!responses.length) {
    await log(0, 0);
    return { ok: false, error: warnings[0] ?? "Não foi possível ler o volume de anúncios." };
  }

  // direct update by page ID (without reading pages first: the read would be cut at ~1000 rows by PostgREST);
  // a page Meta listed that AdsForge doesn't have simply matches no row
  const volume = [...aggregateVolume(responses)];
  const sb = admin();
  const now = new Date().toISOString();
  let savedPages = 0, failures = 0;
  for (let i = 0; i < volume.length; i += 20) {
    const batch = await Promise.all(volume.slice(i, i + 20).map(([id, v]) =>
      sb.from("pages").update({ ads_running: v.running, ads_limit: v.limit, ads_volume_synced_at: now }, { count: "exact" }).eq("fb_page_id", id)));
    for (const r of batch) {
      if (r.error) failures++;
      else if (r.count) savedPages++;
    }
  }
  await log(savedPages, failures);
  revalidatePath("/paginas");
  if (failures && !savedPages) return { ok: false, error: "Não foi possível salvar os slots das páginas." };
  if (failures) warnings.unshift(`${failures} ${failures === 1 ? "página não foi salva" : "páginas não foram salvas"}; sincronize de novo.`);
  return { ok: true, pages: savedPages, warnings };
}

export async function setPagesBlacklistAction(
  pageIds: string[],
  blacklisted: boolean,
): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const sb = await createClient();
  const res = await setPagesBlacklist(sb, { pageIds, blacklisted });
  await logActivity({
    action: blacklisted ? "paginas.blacklist" : "paginas.unblacklist",
    targetType: "page",
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? { count: res.updated } : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}

export async function createPagePoolAction(
  input: unknown,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const sb = await createClient();
  const res = await createPagePool(sb, input, me.userId);
  await logActivity({
    action: "paginas.pool_criar",
    targetType: "page_pool",
    targetId: res.ok ? res.id : undefined,
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? undefined : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}

export async function updatePagePoolAction(
  poolId: string,
  input: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const sb = await createClient();
  const res = await updatePagePool(sb, poolId, input);
  await logActivity({
    action: "paginas.pool_editar",
    targetType: "page_pool",
    targetId: poolId,
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? undefined : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}

export async function deletePagePoolAction(
  poolId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const sb = await createClient();
  const res = await deletePagePool(sb, poolId);
  await logActivity({
    action: "paginas.pool_excluir",
    targetType: "page_pool",
    targetId: poolId,
    result: res.ok ? "ok" : "erro",
    detail: res.ok ? undefined : { error: res.error },
  });
  if (!res.ok) return res;
  revalidatePath("/paginas");
  revalidatePath("/criar-campanha");
  return res;
}
