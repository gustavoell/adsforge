import "server-only";
import { loadConnectionProxyById, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import { admin } from "@/lib/supabase/admin";
import type { Connection } from "@/lib/db-types";

// Data access for sync/connections (service role). The interface exists so tests can inject a fake.
export type AccountRow = {
  fb_account_id: string;
  name: string;
  currency: string | null;
  timezone: string | null;
  status: string | null;
  amount_spent: number | null; // currency minor units
  balance: number | null; // currency minor units
  payment_state: string | null;
  last_sync_at: string;
  // always sent in the upsert: a column missing in one row of the batch becomes null anyway
  spend_today: number | null; // minor units; null = read failed
  spend_yesterday: number | null;
  spend_read_at: string | null;
  fb_business_id: string | null;
  bm_created_at: string | null;
};
export type PageRow = {
  fb_page_id: string;
  name: string;
  picture_url: string | null;
  ig_account_id: string | null;
  ig_username: string | null;
  can_advertise: boolean;
  category: string | null;
};
export type NewConnection = {
  kind: Connection["kind"];
  name: string;
  fb_user_id: string | null;
  fb_business_id: string | null;
  token_enc: string;
  token_expires_at: string | null;
  created_by: string | null;
  app_id?: string | null;
  app_secret_enc?: string | null;
  proxy_mode?: Connection["proxy_mode"];
  proxy_id?: string | null;
  custom_proxy_protocol?: Connection["custom_proxy_protocol"];
  custom_proxy_host?: string | null;
  custom_proxy_port?: number | null;
  custom_proxy_username_enc?: string | null;
  custom_proxy_password_enc?: string | null;
  custom_proxy_has_auth?: boolean;
  custom_proxy_country?: string | null;
  block_ip_leak?: boolean;
};
export type ConnectionPatch = Partial<
  Pick<Connection, "status" | "last_error" | "last_sync_at" | "name" | "token_expires_at" | "permissions" | "proxy_mode" | "proxy_id" | "custom_proxy_protocol" | "custom_proxy_country" | "custom_proxy_has_auth" | "block_ip_leak"> & {
    token_enc: string;
    app_secret_enc: string | null;
    app_id: string | null;
    custom_proxy_host: string | null;
    custom_proxy_port: number | null;
    custom_proxy_username_enc: string | null;
    custom_proxy_password_enc: string | null;
  }
>;

export interface Store {
  getConnection(id: string): Promise<{ id: string; kind: Connection["kind"]; fb_business_id: string | null; token_enc: string; app_secret_enc?: string | null; app_id?: string | null; fb_user_id?: string | null; proxy?: ProxyConfig | null } | null>;
  findConnection(kind: Connection["kind"], fbUserId: string, fbBusinessId: string | null, appId?: string | null): Promise<Connection | null>;
  insertConnection(row: NewConnection): Promise<Connection>;
  patchConnection(id: string, patch: ConnectionPatch): Promise<void>;
  saveBusinesses(connId: string, rows: { fb_business_id: string; name: string }[]): Promise<void>;
  saveAccounts(connId: string, rows: AccountRow[]): Promise<void>;
  markMissing(connId: string, keepFbIds: string[]): Promise<void>;
  savePages(connId: string, rows: PageRow[]): Promise<void>;
  savePixels(rows: { fb_account_id: string; fb_pixel_id: string; name: string }[]): Promise<void>;
  // after a full read: deletes pages, BMs and pixels (of the accounts read) that didn't come back
  prune(connId: string, keep: { pages: string[]; businesses: string[]; accounts: string[]; pixels: string[] }): Promise<void>;
  // Facebook account name (separate from the nickname); optional in tests
  setFbName?(id: string, name: string): Promise<void>;
}

const COLS = "id,kind,name,fb_user_id,fb_business_id,token_expires_at,status,last_error,last_sync_at,created_by,app_id,permissions";
// in(...) filters go in the URL: chunk so it doesn't exceed ~8 KB with hundreds of accounts
const CHUNK = 150;
const chunks = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK));
// shortcut: without migration 0020 the pages.category column doesn't exist; the upsert fails (42703/PGRST204), retries without it
// and the flag skips the attempt on later syncs until the process restarts. Merge after applying 0020.
let skipCategory = false;
const isMissingColumn = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";
const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export function supabaseStore(): Store {
  const sb = admin();
  return {
    async getConnection(id) {
      const row = ok(await sb.from("connections").select("id,kind,fb_business_id,token_enc,app_secret_enc,app_id,fb_user_id").eq("id", id).maybeSingle());
      if (!row) return null;
      const proxy = await loadConnectionProxyById(sb as unknown as ProxyDbLike, row.id as string);
      return { ...row, proxy };
    },
    async findConnection(kind, fbUserId, fbBusinessId, appId) {
      let q = sb.from("connections").select(COLS).eq("kind", kind).eq("fb_user_id", fbUserId);
      if (fbBusinessId) q = q.eq("fb_business_id", fbBusinessId);
      if (appId) q = q.eq("app_id", appId);
      return ok(await q.limit(1).maybeSingle()) as Connection | null;
    },
    async insertConnection(row) {
      return ok(await sb.from("connections").insert(row).select(COLS).single()) as Connection;
    },
    async patchConnection(id, patch) {
      ok(await sb.from("connections").update(patch).eq("id", id));
    },
    async setFbName(id, name) {
      // just a complement: the connection was already saved, so a failure here doesn't break the registration
      await sb.from("connections").update({ fb_name: name }).eq("id", id);
    },
    async saveBusinesses(connId, rows) {
      if (rows.length) ok(await sb.from("businesses").upsert(rows.map((r) => ({ ...r, connection_id: connId })), { onConflict: "connection_id,fb_business_id" }));
    },
    async saveAccounts(connId, rows) {
      // upsert by fb_account_id: an account found again through another connection is relinked to this one
      if (rows.length) ok(await sb.from("ad_accounts").upsert(rows.map((r) => ({ ...r, connection_id: connId })), { onConflict: "fb_account_id" }));
    },
    async markMissing(connId, keep) {
      const k = new Set(keep);
      const current = ok(await sb.from("ad_accounts").select("id,fb_account_id").eq("connection_id", connId)) ?? [];
      const missing = current.filter((a) => !k.has(a.fb_account_id as string)).map((a) => a.id as string);
      for (const f of chunks(missing)) ok(await sb.from("ad_accounts").update({ status: "sumiu" }).in("id", f));
    },
    async savePages(connId, rows) {
      if (!rows.length) return;
      const write = (withCategory: boolean) => sb.from("pages").upsert(
        rows.map((r) => ({ ...(withCategory ? r : Object.fromEntries(Object.entries(r).filter(([k]) => k !== "category"))), connection_id: connId })),
        { onConflict: "connection_id,fb_page_id" },
      );
      let r = await write(!skipCategory);
      if (!skipCategory && isMissingColumn(r.error)) { skipCategory = true; r = await write(false); }
      ok(r);
    },
    async savePixels(rows) {
      if (!rows.length) return;
      const ids = (await Promise.all(chunks([...new Set(rows.map((r) => r.fb_account_id))]).map(async (f) => ok(await sb.from("ad_accounts").select("id,fb_account_id").in("fb_account_id", f)) ?? []))).flat();
      const byFb = new Map(ids.map((a) => [a.fb_account_id as string, a.id as string]));
      const out = rows.flatMap((r) => (byFb.has(r.fb_account_id) ? [{ ad_account_id: byFb.get(r.fb_account_id)!, fb_pixel_id: r.fb_pixel_id, name: r.name }] : []));
      if (out.length) ok(await sb.from("pixels").upsert(out, { onConflict: "ad_account_id,fb_pixel_id" }));
    },
    async prune(connId, keep) {
      const notKept = <R extends Record<string, unknown>>(rows: R[] | null, field: keyof R, keepIds: string[]) => {
        const k = new Set(keepIds);
        return (rows ?? []).filter((r) => !k.has(r[field] as string)).map((r) => r.id as string);
      };
      const pageIds = notKept(ok(await sb.from("pages").select("id,fb_page_id").eq("connection_id", connId)), "fb_page_id", keep.pages);
      for (const f of chunks(pageIds)) ok(await sb.from("pages").delete().in("id", f));
      const bms = notKept(ok(await sb.from("businesses").select("id,fb_business_id").eq("connection_id", connId)), "fb_business_id", keep.businesses);
      for (const f of chunks(bms)) ok(await sb.from("businesses").delete().in("id", f));
      for (const accountChunk of chunks(keep.accounts)) {
        const ids = (ok(await sb.from("ad_accounts").select("id").eq("connection_id", connId).in("fb_account_id", accountChunk)) ?? []).map((a) => a.id as string);
        if (!ids.length) continue;
        const pixelIds = notKept(ok(await sb.from("pixels").select("id,fb_pixel_id").in("ad_account_id", ids)), "fb_pixel_id", keep.pixels);
        for (const f of chunks(pixelIds)) ok(await sb.from("pixels").delete().in("id", f));
      }
    },
  };
}
