import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Page, PagePool, PagePoolItem } from "@/lib/db-types";

export const POOL_NAME_MAX = 80;
export const POOL_DESC_MAX = 400;
export const POOL_MAX_PAGES = 200;

export const poolDistributionModeSchema = z.enum(["ad", "adset"]);
export type PoolDistributionMode = z.infer<typeof poolDistributionModeSchema>;

export const pagePoolInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome do pool")
    .max(POOL_NAME_MAX, `Nome deve ter no máximo ${POOL_NAME_MAX} caracteres`),
  description: z
    .string()
    .trim()
    .max(POOL_DESC_MAX, `Descrição deve ter no máximo ${POOL_DESC_MAX} caracteres`)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  pageIds: z
    .array(z.uuid("Página inválida"))
    .max(POOL_MAX_PAGES, `Máximo de ${POOL_MAX_PAGES} páginas por pool`)
    .refine((ids) => new Set(ids).size === ids.length, "Há páginas repetidas no pool"),
});

export type PagePoolInput = z.infer<typeof pagePoolInputSchema>;

export const blacklistToggleSchema = z.object({
  pageIds: z
    .array(z.uuid("Página inválida"))
    .min(1, "Selecione ao menos uma página")
    .max(500, "Máximo de 500 páginas por operação"),
  blacklisted: z.boolean(),
});

export type PagePoolItemSummary = {
  pageId: string;
  fbPageId: string;
  name: string;
  pictureUrl: string | null;
  connectionId: string;
  canAdvertise: boolean;
  blacklisted: boolean;
  igId: string | null;
  igUser: string | null;
  position: number;
};

export type PagePoolWithItems = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  items: PagePoolItemSummary[];
};

export type PoolPageCandidate = {
  fbPageId: string;
  name: string;
  blacklisted?: boolean;
  canAdvertise?: boolean;
  connectionId?: string;
  position?: number;
  igId?: string | null;
  igUser?: string | null;
};

export type BlacklistedDraftHit = {
  adAccountId: string;
  fbPageId: string;
  name: string;
};

/** Remove páginas marcadas na blacklist. */
export function filterNonBlacklistedPages<T extends { blacklisted?: boolean }>(pages: readonly T[]): T[] {
  return pages.filter((p) => !p.blacklisted);
}

/** Filtra páginas ativas de um pool (fora da blacklist e, opcionalmente, aptas a anunciar e da mesma conexão). */
export function filterActivePoolPages<T extends { blacklisted?: boolean; canAdvertise?: boolean; connectionId?: string }>(
  pages: readonly T[],
  opts?: { connectionId?: string | null; requireCanAdvertise?: boolean },
): T[] {
  return pages.filter((p) => {
    if (p.blacklisted) return false;
    if (opts?.requireCanAdvertise && p.canAdvertise === false) return false;
    if (opts?.connectionId && p.connectionId !== undefined && p.connectionId !== opts.connectionId) return false;
    return true;
  });
}

/** Ordena itens de um pool de forma determinística por posição, nome e ID do Facebook. */
export function sortPoolPages<T extends { position?: number; name?: string; fbPageId?: string }>(pages: readonly T[]): T[] {
  return [...pages].sort((a, b) => {
    const posDiff = (a.position ?? 0) - (b.position ?? 0);
    if (posDiff !== 0) return posDiff;
    const nameDiff = (a.name ?? "").localeCompare(b.name ?? "", "pt-BR");
    if (nameDiff !== 0) return nameDiff;
    return (a.fbPageId ?? "").localeCompare(b.fbPageId ?? "");
  });
}

/** Seleciona deterministicamente a próxima página ativa do pool (rodízio por anúncio ou por conjunto). */
export function pickPoolPage<T extends { blacklisted?: boolean; canAdvertise?: boolean; connectionId?: string }>(
  pages: readonly T[],
  opts: {
    mode?: PoolDistributionMode;
    adsetIndex: number;
    adIndex: number;
    connectionId?: string | null;
    requireCanAdvertise?: boolean;
  },
): T | null {
  const active = filterActivePoolPages(pages, {
    connectionId: opts.connectionId,
    requireCanAdvertise: opts.requireCanAdvertise,
  });
  if (!active.length) return null;
  const rawIdx = (opts.mode ?? "ad") === "adset" ? opts.adsetIndex : opts.adIndex;
  const idx = Math.max(0, Math.floor(rawIdx));
  return active[idx % active.length];
}

/** Gera a sequência determinística de páginas para N slots (útil para prévia e testes). */
export function distributePoolPages<T extends { blacklisted?: boolean; canAdvertise?: boolean; connectionId?: string }>(
  pages: readonly T[],
  count: number,
  opts?: {
    mode?: PoolDistributionMode;
    adsPerAdset?: number;
    startIndex?: number;
    connectionId?: string | null;
    requireCanAdvertise?: boolean;
  },
): T[] {
  const active = filterActivePoolPages(pages, {
    connectionId: opts?.connectionId,
    requireCanAdvertise: opts?.requireCanAdvertise,
  });
  if (!active.length || count <= 0) return [];
  const mode = opts?.mode ?? "ad";
  const perAdset = Math.max(1, Math.floor(opts?.adsPerAdset ?? 1));
  const start = Math.max(0, Math.floor(opts?.startIndex ?? 0));
  return Array.from({ length: count }, (_, i) => {
    const slot = mode === "adset" ? Math.floor((start + i) / perAdset) : start + i;
    return active[slot % active.length];
  });
}

/** Garante que nenhuma página da blacklist entre em um pool. */
export function validatePagesNotBlacklisted(
  pageIds: readonly string[],
  blacklistedIds: ReadonlySet<string>,
): { ok: true } | { ok: false; blockedIds: string[] } {
  const blockedIds = pageIds.filter((id) => blacklistedIds.has(id));
  return blockedIds.length ? { ok: false, blockedIds } : { ok: true };
}

/** Detecta páginas em blacklist ainda referenciadas em contas de um rascunho. */
export function findBlacklistedDraftPages(
  accounts: readonly { adAccountId: string; pageId?: string | null }[],
  blacklistedPages: readonly { fbPageId: string; name: string; connectionId?: string | null }[],
  accountConnections?: ReadonlyMap<string, string | null> | Record<string, string | null>,
): BlacklistedDraftHit[] {
  if (!accounts.length || !blacklistedPages.length) return [];
  const connOf = (id: string) => {
    if (!accountConnections) return undefined;
    return accountConnections instanceof Map
      ? accountConnections.get(id)
      : (accountConnections as Record<string, string | null>)[id];
  };
  const hits: BlacklistedDraftHit[] = [];
  for (const acc of accounts) {
    const pid = acc.pageId?.trim();
    if (!pid) continue;
    const accConn = connOf(acc.adAccountId);
    const match = blacklistedPages.find(
      (p) => p.fbPageId === pid && (!accConn || !p.connectionId || p.connectionId === accConn),
    );
    if (match) hits.push({ adAccountId: acc.adAccountId, fbPageId: pid, name: match.name });
  }
  return hits;
}

const CHUNK = 150;
function chunkIds<T>(ids: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, (i + 1) * CHUNK));
}

export async function listPagePools(sb: SupabaseClient): Promise<PagePoolWithItems[]> {
  const { data: poolsData, error: poolsError } = await sb
    .from("page_pools")
    .select("id,name,description,created_by,created_at,updated_at")
    .order("name");
  if (poolsError) throw new Error(poolsError.message);
  const pools = (poolsData ?? []) as PagePool[];
  if (!pools.length) return [];

  const poolIds = pools.map((p) => p.id);
  const items: PagePoolItem[] = [];
  for (const batch of chunkIds(poolIds)) {
    const { data, error } = await sb
      .from("page_pool_items")
      .select("pool_id,page_id,position")
      .in("pool_id", batch)
      .order("position")
      .order("page_id");
    if (error) throw new Error(error.message);
    items.push(...((data ?? []) as PagePoolItem[]));
  }

  const pageIds = [...new Set(items.map((it) => it.page_id))];
  const pageMap = new Map<string, Page>();
  for (const batch of chunkIds(pageIds)) {
    const { data, error } = await sb
      .from("pages")
      .select("id,connection_id,fb_page_id,name,picture_url,ig_account_id,ig_username,can_advertise,blacklisted")
      .in("id", batch);
    if (error) throw new Error(error.message);
    for (const p of (data ?? []) as Page[]) pageMap.set(p.id, p);
  }

  const byPool = new Map<string, PagePoolItemSummary[]>();
  for (const it of items) {
    const p = pageMap.get(it.page_id);
    if (!p) continue;
    const list = byPool.get(it.pool_id) ?? [];
    list.push({
      pageId: p.id,
      fbPageId: p.fb_page_id,
      name: p.name,
      pictureUrl: p.picture_url,
      connectionId: p.connection_id,
      canAdvertise: p.can_advertise,
      blacklisted: !!p.blacklisted,
      igId: p.ig_account_id,
      igUser: p.ig_username,
      position: it.position,
    });
    byPool.set(it.pool_id, list);
  }

  return pools.map((pool) => ({
    id: pool.id,
    name: pool.name,
    description: pool.description,
    createdAt: pool.created_at,
    updatedAt: pool.updated_at,
    items: sortPoolPages(byPool.get(pool.id) ?? []),
  }));
}

async function ensureEligiblePoolPages(
  sb: SupabaseClient,
  pageIds: readonly string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!pageIds.length) return { ok: true };
  const found = new Map<string, { blacklisted: boolean }>();
  for (const batch of chunkIds(pageIds)) {
    const { data, error } = await sb.from("pages").select("id,blacklisted").in("id", batch);
    if (error) return { ok: false, error: "Não foi possível validar as páginas selecionadas." };
    for (const row of (data ?? []) as { id: string; blacklisted?: boolean }[]) {
      found.set(row.id, { blacklisted: !!row.blacklisted });
    }
  }
  if (found.size !== pageIds.length) {
    return { ok: false, error: "Uma ou mais páginas selecionadas não foram encontradas." };
  }
  const blacklistedSet = new Set([...found.entries()].filter(([, v]) => v.blacklisted).map(([id]) => id));
  const check = validatePagesNotBlacklisted(pageIds, blacklistedSet);
  if (!check.ok) {
    return { ok: false, error: "Páginas na blacklist não podem ser adicionadas ao pool." };
  }
  return { ok: true };
}

export async function createPagePool(
  sb: SupabaseClient,
  rawInput: unknown,
  userId: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const parsed = pagePoolInputSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do pool inválidos." };
  const { name, description, pageIds } = parsed.data;

  const eligible = await ensureEligiblePoolPages(sb, pageIds);
  if (!eligible.ok) return eligible;

  const { data: pool, error } = await sb
    .from("page_pools")
    .insert({ name, description, created_by: userId })
    .select("id")
    .single();
  if (error || !pool) return { ok: false, error: "Não foi possível criar o pool de páginas." };

  if (pageIds.length) {
    const rows = pageIds.map((pageId, position) => ({ pool_id: pool.id as string, page_id: pageId, position }));
    const { error: itemsErr } = await sb.from("page_pool_items").insert(rows);
    if (itemsErr) {
      await sb.from("page_pools").delete().eq("id", pool.id);
      return { ok: false, error: "Não foi possível vincular as páginas ao pool." };
    }
  }
  return { ok: true, id: pool.id as string };
}

export async function updatePagePool(
  sb: SupabaseClient,
  poolId: string,
  rawInput: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(poolId).success) return { ok: false, error: "Pool inválido." };
  const parsed = pagePoolInputSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do pool inválidos." };
  const { name, description, pageIds } = parsed.data;

  const eligible = await ensureEligiblePoolPages(sb, pageIds);
  if (!eligible.ok) return eligible;

  const { data: updated, error } = await sb
    .from("page_pools")
    .update({ name, description, updated_at: new Date().toISOString() })
    .eq("id", poolId)
    .select("id");
  if (error || !updated?.length) return { ok: false, error: "Pool não encontrado ou sem permissão para editar." };

  const { data: existingItems, error: readErr } = await sb
    .from("page_pool_items")
    .select("page_id")
    .eq("pool_id", poolId);
  if (readErr) return { ok: false, error: "Não foi possível atualizar as páginas do pool." };

  const nextSet = new Set(pageIds);
  const toDelete = ((existingItems ?? []) as { page_id: string }[])
    .map((r) => r.page_id)
    .filter((id) => !nextSet.has(id));
  if (toDelete.length) {
    const { error: delErr } = await sb
      .from("page_pool_items")
      .delete()
      .eq("pool_id", poolId)
      .in("page_id", toDelete);
    if (delErr) return { ok: false, error: "Não foi possível remover páginas antigas do pool." };
  }

  if (pageIds.length) {
    const rows = pageIds.map((pageId, position) => ({ pool_id: poolId, page_id: pageId, position }));
    const { error: upsertErr } = await sb.from("page_pool_items").upsert(rows, { onConflict: "pool_id,page_id" });
    if (upsertErr) return { ok: false, error: "Não foi possível atualizar a ordem das páginas do pool." };
  }

  return { ok: true };
}

export async function deletePagePool(
  sb: SupabaseClient,
  poolId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(poolId).success) return { ok: false, error: "Pool inválido." };
  const { data, error } = await sb.from("page_pools").delete().eq("id", poolId).select("id");
  if (error || !data?.length) return { ok: false, error: "Não foi possível excluir o pool." };
  return { ok: true };
}

export async function setPagesBlacklist(
  sb: SupabaseClient,
  rawInput: unknown,
): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  const parsed = blacklistToggleSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Páginas inválidas." };
  const { pageIds, blacklisted } = parsed.data;
  const nowIso = blacklisted ? new Date().toISOString() : null;
  let updated = 0;

  for (const batch of chunkIds(pageIds)) {
    const { data, error } = await sb
      .from("pages")
      .update({ blacklisted, blacklisted_at: nowIso })
      .in("id", batch)
      .select("id");
    if (error) return { ok: false, error: "Não foi possível atualizar a blacklist." };
    updated += data?.length ?? 0;
  }
  return { ok: true, updated };
}
