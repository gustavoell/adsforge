import { decrypt } from "@/lib/crypto";
import { appSecretOf } from "./app-secret";
import { graph, graphPaged, MetaError, type Paged } from "./client";
import { metaErrorMessage } from "./errors";
import { toMinorUnits } from "./money";
import type { AccountRow, PageRow, Store } from "./store";

export type SyncDeps = { graph: typeof graph; graphPaged: typeof graphPaged; db: Store };

const ACCT_FIELDS = "name,currency,timezone_name,account_status,amount_spent,balance,funding_source_details,business{id,name}";
const PAGE_FIELDS = "name,category,picture{url},instagram_business_account{id,username},tasks";
const LIMIT = 100; // items per Meta page (the default is 25)
const CONCURRENCY = 4;

type RawAcct = {
  id: string;
  name?: string;
  currency?: string;
  timezone_name?: string;
  account_status?: number;
  amount_spent?: string;
  balance?: string;
  funding_source_details?: { display_string?: string };
  business?: { id: string; name?: string };
};
type RawPage = {
  id: string;
  name?: string;
  category?: string;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id: string; username?: string };
  tasks?: string[];
};

// one value per Meta code (account_status); 1/2/101 keep the old value because other screens compare against it
const STATUS_CODE: Record<number, string> = {
  1: "ativa", 2: "desativada", 3: "pendente", 7: "em análise de risco", 8: "aguardando liquidação", 9: "em carência",
  100: "pendente fechamento", 101: "encerrada",
};
export function accountStatusLabel(code: number | undefined): string | null {
  if (code === undefined || code === null) return null;
  return STATUS_CODE[code] ?? String(code);
}

export const PARTIAL_SYNC_NOTICE = "Sincronizado em parte: o Facebook não liberou parte das listas. Nada foi apagado; sincronize de novo mais tarde.";

// fn on each item with at most `limit` in flight; results in xs order.
// On the first error it stops starting new ones, waits for those already started and rejects with that error.
export async function mapLimit<T, R>(xs: readonly T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length);
  let next = 0;
  let failure: { error: unknown } | undefined;
  const worker = async () => {
    while (!failure && next < xs.length) {
      const i = next++;
      try {
        out[i] = await fn(xs[i]);
      } catch (err) {
        failure ??= { error: err };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), xs.length) }, worker));
  if (failure) throw failure.error;
  return out;
}

const num = (s?: string) => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));

export async function syncConnection(connectionId: string, deps: Partial<SyncDeps> = {}) {
  const db = deps.db ?? (await import("./store")).supabaseStore();
  const gp0 = deps.graphPaged ?? graphPaged;
  const g0 = deps.graph ?? graph;
  const conn = await db.getConnection(connectionId);
  if (!conn) throw new Error("Conexão não encontrada.");
  try {
    const token = decrypt(conn.token_enc);
    // the proof uses the secret of the app that issued the token (kind 'app' = the connection's own)
    const appSecret = appSecretOf(conn);
    const proxy = conn.proxy ?? null;
    if (proxy && "blocked" in proxy) throw new MetaError(proxy.blocked, 0, "invalid", proxy.blocked);
    const gp = ((t, path, params = {}, o = {}) => gp0(t, path, { limit: LIMIT, ...params }, { ...o, appSecret, proxy })) as typeof graphPaged;
    const g = ((t, path, o = {}) => g0(t, path, { ...o, appSecret, proxy })) as typeof graph;
    // a list Meta refuses for permission doesn't break the others, but marks the read as incomplete
    let incomplete = false;
    const tolerant = <T>(p: Promise<T[]>) =>
      p.catch((e) => {
        if (e instanceof MetaError && e.kind === "permission") { incomplete = true; return [] as T[]; }
        throw e;
      });
    // a list cut at the page cap also doesn't prove the rest is gone
    const markIncomplete = <T>(xs: Paged<T>) => { if (xs.incomplete) incomplete = true; return xs; };
    const list = <T>(path: string, params: Record<string, unknown> = {}) => tolerant(gp<T>(token, path, params).then(markIncomplete));

    let businesses: { id: string; name: string }[];
    const rawAccts: RawAcct[] = [];
    // system user: only what was granted to it (assigned accounts and pages), not the whole BM
    rawAccts.push(...markIncomplete(await gp<RawAcct>(token, "me/adaccounts", { fields: ACCT_FIELDS })));
    const pages = markIncomplete(await gp<RawPage>(token, "me/accounts", { fields: PAGE_FIELDS }));
    if (conn.kind !== "system_user") {
      businesses = markIncomplete(await gp<{ id: string; name: string }>(token, "me/businesses", { fields: "id,name" }));
      const edges = businesses.flatMap((b) => ["owned_ad_accounts", "client_ad_accounts"].map((edge) => `${b.id}/${edge}`));
      for (const found of await mapLimit(edges, CONCURRENCY, (path) => list<RawAcct>(path, { fields: ACCT_FIELDS }))) rawAccts.push(...found);
    } else {
      const bms = new Map<string, string>();
      for (const a of rawAccts) if (a.business?.id) bms.set(a.business.id, a.business.name ?? a.business.id);
      const bm = conn.fb_business_id;
      if (bm && !bms.has(bm)) {
        const b = await g<{ name?: string }>(token, bm, { params: { fields: "id,name" } }).catch(() => null);
        if (b?.name) bms.set(bm, b.name);
      }
      businesses = [...bms].map(([id, name]) => ({ id, name }));
    }

    const now = new Date().toISOString();
    const accounts = new Map<string, AccountRow>();
    for (const a of rawAccts) {
      accounts.set(a.id, {
        fb_account_id: a.id,
        name: a.name ?? a.id,
        currency: a.currency ?? null,
        timezone: a.timezone_name ?? null,
        status: accountStatusLabel(a.account_status),
        amount_spent: num(a.amount_spent),
        balance: num(a.balance),
        payment_state: a.funding_source_details?.display_string ?? null,
        last_sync_at: now,
        spend_today: null, spend_yesterday: null, spend_read_at: null,
        fb_business_id: a.business?.id ?? null, bm_created_at: null,
      });
    }
    const pageRows = new Map<string, PageRow>();
    for (const p of pages) {
      pageRows.set(p.id, {
        fb_page_id: p.id,
        name: p.name ?? p.id,
        picture_url: p.picture?.data?.url ?? null,
        ig_account_id: p.instagram_business_account?.id ?? null,
        ig_username: p.instagram_business_account?.username ?? null,
        can_advertise: p.tasks ? p.tasks.includes("ADVERTISE") : true,
        category: p.category || null,
      });
    }
    // pixels in batches (?ids=, 50 accounts per call); one refused id fails the batch, so that batch falls back to one call per account
    const pixels: { fb_account_id: string; fb_pixel_id: string; name: string }[] = [];
    const ids = [...accounts.keys()];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      const r = await g<Record<string, { adspixels?: { data?: { id: string; name?: string }[]; paging?: { next?: string } } }>>(token, "", { params: { ids: batch.join(","), fields: `adspixels.limit(${LIMIT}){id,name}` } })
        .catch((e) => { if (e instanceof MetaError && (e.kind === "permission" || e.kind === "invalid")) return null; throw e; });
      // an account with more pixels than the batch limit (paging.next) is also read in full, with a call just for it
      const pixelLists = await mapLimit(batch, CONCURRENCY, async (id) => {
        const fromBatch = r?.[id]?.adspixels;
        return r && !fromBatch?.paging?.next ? fromBatch?.data ?? [] : list<{ id: string; name?: string }>(`${id}/adspixels`, { fields: "id,name" });
      });
      batch.forEach((id, k) => { for (const px of pixelLists[k]) pixels.push({ fb_account_id: id, fb_pixel_id: px.id, name: px.name ?? px.id }); });
    }

    // today's/yesterday's spend (in the account time zone) and BM creation, in separate batches: they're display-only numbers,
    // so a refused batch stays without a value (null) and neither breaks the sync nor falls back to one call per account
    const displayOnly = (e: unknown) => { if (e instanceof MetaError && e.kind !== "auth") return null; throw e; };
    const batches = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / 50) }, (_, i) => xs.slice(i * 50, i * 50 + 50));
    const spendBatches = ([["today", "spend_today"], ["yesterday", "spend_yesterday"]] as const).flatMap(([preset, field]) => batches(ids).map((batch) => ({ preset, field, batch })));
    await mapLimit(spendBatches, CONCURRENCY, async ({ preset, field, batch }) => {
      const r = await g<Record<string, { insights?: { data?: { spend?: string }[] } }>>(token, "", { params: { ids: batch.join(","), fields: `insights.date_preset(${preset}){spend}` } }).catch(displayOnly);
      if (!r) return;
      for (const id of batch) {
        const a = accounts.get(id)!;
        // an account without an insights row in the period spent 0
        a[field] = toMinorUnits(Number(r[id]?.insights?.data?.[0]?.spend ?? 0) || 0, a.currency ?? "BRL");
        a.spend_read_at = now;
      }
    });
    // created_time outside adaccounts' business{}: a permission error there would break the whole list
    const bmIds = [...new Set([...accounts.values()].map((a) => a.fb_business_id).filter((b): b is string => !!b))];
    for (const batch of batches(bmIds)) {
      const r = await g<Record<string, { created_time?: string }>>(token, "", { params: { ids: batch.join(","), fields: "created_time" } }).catch(displayOnly);
      for (const a of accounts.values()) if (a.fb_business_id && batch.includes(a.fb_business_id)) a.bm_created_at = r?.[a.fb_business_id]?.created_time ?? null;
    }

    await db.saveBusinesses(connectionId, businesses.map((b) => ({ fb_business_id: b.id, name: b.name })));
    await db.saveAccounts(connectionId, [...accounts.values()]);
    await db.savePages(connectionId, [...pageRows.values()]);
    await db.savePixels(pixels);
    // only a complete read can tell that something left our access
    if (!incomplete) {
      await db.markMissing(connectionId, ids);
      await db.prune(connectionId, { pages: [...pageRows.keys()], businesses: businesses.map((b) => b.id), accounts: ids, pixels: pixels.map((p) => p.fb_pixel_id) });
    }
    // granted permissions (profile/app); a system user has no /me/permissions
    const perms = conn.kind === "system_user" ? null : await gp<{ permission: string; status: string }>(token, "me/permissions").catch(() => null);
    await db.patchConnection(connectionId, {
      status: "ok", last_error: incomplete ? PARTIAL_SYNC_NOTICE : null, last_sync_at: now,
      ...(perms ? { permissions: perms.filter((p) => p.status === "granted").map((p) => p.permission) } : {}),
    });
    return { accounts: accounts.size, pages: pageRows.size, pixels: pixels.length, incompleto: incomplete };
  } catch (e) {
    const m = e instanceof MetaError ? e : null;
    await db.patchConnection(connectionId, {
      status: m?.kind === "auth" ? "expired" : "error",
      last_error: metaErrorMessage(e, "Falha inesperada na sincronização."),
    });
    throw e;
  }
}
