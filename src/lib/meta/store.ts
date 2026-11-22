import "server-only";
import { admin } from "@/lib/supabase/admin";
import type { Connection } from "@/lib/db-types";

// Acesso a dados da sincronização/conexões (service role). Interface existe para os testes injetarem um falso.
export type AccountRow = {
  fb_account_id: string;
  name: string;
  currency: string | null;
  timezone: string | null;
  status: string | null;
  amount_spent: number | null; // unidades menores da moeda
  balance: number | null; // unidades menores da moeda
  payment_state: string | null;
  last_sync_at: string;
};
export type PageRow = {
  fb_page_id: string;
  name: string;
  picture_url: string | null;
  ig_account_id: string | null;
  ig_username: string | null;
  can_advertise: boolean;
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
};
export type ConnectionPatch = Partial<
  Pick<Connection, "status" | "last_error" | "last_sync_at" | "name" | "token_expires_at" | "permissions"> & { token_enc: string; app_secret_enc: string | null }
>;

export interface Store {
  getConnection(id: string): Promise<{ id: string; kind: Connection["kind"]; fb_business_id: string | null; token_enc: string; app_secret_enc?: string | null } | null>;
  findConnection(kind: Connection["kind"], fbUserId: string, fbBusinessId: string | null, appId?: string | null): Promise<Connection | null>;
  insertConnection(row: NewConnection): Promise<Connection>;
  patchConnection(id: string, patch: ConnectionPatch): Promise<void>;
  saveBusinesses(connId: string, rows: { fb_business_id: string; name: string }[]): Promise<void>;
  saveAccounts(connId: string, rows: AccountRow[]): Promise<void>;
  markMissing(connId: string, keepFbIds: string[]): Promise<void>;
  savePages(connId: string, rows: PageRow[]): Promise<void>;
  savePixels(rows: { fb_account_id: string; fb_pixel_id: string; name: string }[]): Promise<void>;
}

const COLS = "id,kind,name,fb_user_id,fb_business_id,token_expires_at,status,last_error,last_sync_at,created_by,app_id,permissions";
const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export function supabaseStore(): Store {
  const sb = admin();
  return {
    async getConnection(id) {
      return ok(await sb.from("connections").select("id,kind,fb_business_id,token_enc,app_secret_enc").eq("id", id).maybeSingle());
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
    async saveBusinesses(connId, rows) {
      if (rows.length) ok(await sb.from("businesses").upsert(rows.map((r) => ({ ...r, connection_id: connId })), { onConflict: "connection_id,fb_business_id" }));
    },
    async saveAccounts(connId, rows) {
      // upsert por fb_account_id: conta reencontrada por outra conexão é religada a esta
      if (rows.length) ok(await sb.from("ad_accounts").upsert(rows.map((r) => ({ ...r, connection_id: connId })), { onConflict: "fb_account_id" }));
    },
    async markMissing(connId, keep) {
      let q = sb.from("ad_accounts").update({ status: "sumiu" }).eq("connection_id", connId);
      if (keep.length) q = q.not("fb_account_id", "in", `(${keep.join(",")})`);
      ok(await q);
    },
    async savePages(connId, rows) {
      if (rows.length) ok(await sb.from("pages").upsert(rows.map((r) => ({ ...r, connection_id: connId })), { onConflict: "connection_id,fb_page_id" }));
    },
    async savePixels(rows) {
      if (!rows.length) return;
      const ids = ok(await sb.from("ad_accounts").select("id,fb_account_id").in("fb_account_id", [...new Set(rows.map((r) => r.fb_account_id))]));
      const byFb = new Map((ids ?? []).map((a) => [a.fb_account_id as string, a.id as string]));
      const out = rows.flatMap((r) => (byFb.has(r.fb_account_id) ? [{ ad_account_id: byFb.get(r.fb_account_id)!, fb_pixel_id: r.fb_pixel_id, name: r.name }] : []));
      if (out.length) ok(await sb.from("pixels").upsert(out, { onConflict: "ad_account_id,fb_pixel_id" }));
    },
  };
}
