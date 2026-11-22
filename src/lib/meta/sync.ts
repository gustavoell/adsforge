import { decrypt } from "@/lib/crypto";
import { appSecretOf } from "./app-secret";
import { graph, graphPaged, MetaError } from "./client";
import type { AccountRow, PageRow, Store } from "./store";

export type SyncDeps = { graph: typeof graph; graphPaged: typeof graphPaged; db: Store };

const ACCT_FIELDS = "name,currency,timezone_name,account_status,amount_spent,balance,funding_source_details";
const PAGE_FIELDS = "name,picture{url},instagram_business_account{id,username},tasks";

type RawAcct = {
  id: string;
  name?: string;
  currency?: string;
  timezone_name?: string;
  account_status?: number;
  amount_spent?: string;
  balance?: string;
  funding_source_details?: { display_string?: string };
};
type RawPage = {
  id: string;
  name?: string;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id: string; username?: string };
  tasks?: string[];
};

export function accountStatusLabel(code: number | undefined): string | null {
  if (code === undefined || code === null) return null;
  if (code === 1) return "ativa";
  if (code === 2) return "desativada";
  if ([7, 8, 9].includes(code)) return "pendente";
  if (code === 101) return "encerrada";
  return String(code);
}

// BM sem permissão numa lista não derruba a sincronização das outras
const tolerant = <T>(p: Promise<T[]>) =>
  p.catch((e) => {
    if (e instanceof MetaError && e.kind === "permission") return [] as T[];
    throw e;
  });

const num = (s?: string) => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));

export async function syncConnection(connectionId: string, deps: Partial<SyncDeps> = {}) {
  const db = deps.db ?? (await import("./store")).supabaseStore();
  const gp0 = deps.graphPaged ?? graphPaged;
  const g0 = deps.graph ?? graph;
  const conn = await db.getConnection(connectionId);
  if (!conn) throw new Error("Conexão não encontrada.");
  try {
    const token = decrypt(conn.token_enc);
    // o proof usa o segredo do app que emitiu o token (kind 'app' = o da própria conexão)
    const appSecret = appSecretOf(conn);
    const gp = ((t, path, params = {}, o = {}) => gp0(t, path, params, { ...o, appSecret })) as typeof graphPaged;
    const g = ((t, path, o = {}) => g0(t, path, { ...o, appSecret })) as typeof graph;
    const list = <T>(path: string, params: Record<string, unknown> = {}) => tolerant(gp<T>(token, path, params));

    let businesses: { id: string; name: string }[];
    let pages: RawPage[];
    const rawAccts: RawAcct[] = [];
    if (conn.kind !== "system_user") {
      businesses = await gp<{ id: string; name: string }>(token, "me/businesses", { fields: "id,name" });
      rawAccts.push(...(await gp<RawAcct>(token, "me/adaccounts", { fields: ACCT_FIELDS })));
      pages = await gp<RawPage>(token, "me/accounts", { fields: PAGE_FIELDS });
    } else {
      const bm = conn.fb_business_id!;
      const b = await g<{ id: string; name: string }>(token, bm, { params: { fields: "id,name" } });
      businesses = [{ id: b.id ?? bm, name: b.name }];
      pages = [...(await list<RawPage>(`${bm}/owned_pages`, { fields: PAGE_FIELDS })), ...(await list<RawPage>(`${bm}/client_pages`, { fields: PAGE_FIELDS }))];
    }
    for (const b of businesses) {
      for (const edge of ["owned_ad_accounts", "client_ad_accounts"]) {
        rawAccts.push(...(await list<RawAcct>(`${b.id}/${edge}`, { fields: ACCT_FIELDS })));
      }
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
      });
    }
    const pixels: { fb_account_id: string; fb_pixel_id: string; name: string }[] = [];
    for (const id of accounts.keys()) {
      for (const px of await list<{ id: string; name?: string }>(`${id}/adspixels`, { fields: "id,name" })) {
        pixels.push({ fb_account_id: id, fb_pixel_id: px.id, name: px.name ?? px.id });
      }
    }

    await db.saveBusinesses(connectionId, businesses.map((b) => ({ fb_business_id: b.id, name: b.name })));
    await db.saveAccounts(connectionId, [...accounts.values()]);
    await db.markMissing(connectionId, [...accounts.keys()]);
    await db.savePages(connectionId, [...pageRows.values()]);
    await db.savePixels(pixels);
    // permissões liberadas (perfil/app); usuário do sistema não tem /me/permissions
    const perms = conn.kind === "system_user" ? null : await gp<{ permission: string; status: string }>(token, "me/permissions").catch(() => null);
    await db.patchConnection(connectionId, {
      status: "ok", last_error: null, last_sync_at: now,
      ...(perms ? { permissions: perms.filter((p) => p.status === "granted").map((p) => p.permission) } : {}),
    });
    return { accounts: accounts.size, pages: pageRows.size, pixels: pixels.length };
  } catch (e) {
    const m = e instanceof MetaError ? e : null;
    await db.patchConnection(connectionId, {
      status: m?.kind === "auth" ? "expired" : "error",
      last_error: m?.userMessage ?? "Falha inesperada na sincronização.",
    });
    throw e;
  }
}
