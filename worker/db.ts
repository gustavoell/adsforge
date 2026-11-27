import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { BulkItem, BulkJob, Media, MediaUpload } from "@/lib/db-types";

export type ItemPatch = Partial<Pick<BulkItem, "status" | "fb_id" | "error" | "error_kind" | "attempts" | "next_attempt_at" | "needs_check" | "payload">>;

// Tudo o que o worker lê/grava. A implementação Supabase usa a service role (fora do Next).
export interface WorkerDb {
  claimNext(excludeAccounts: string[]): Promise<BulkItem | null>;
  getJob(id: string): Promise<BulkJob>;
  getItem(id: string): Promise<BulkItem | null>;
  // dos candidatos, os fb_id que algum item (de qualquer lote) já usa
  fbIdsTaken(candidates: string[]): Promise<string[]>;
  // só grava se o item ainda pertence a esta execução (claim_token); devolve se gravou
  updateItem(id: string, claimToken: string | null, patch: ItemPatch): Promise<boolean>;
  // heartbeat antes de cada escrita na Meta: renova started_at; false = outro claim pegou o item
  touch(id: string, claimToken: string | null): Promise<boolean>;
  failDescendants(id: string, error: string, errorKind?: string): Promise<void>;
  // devolve os jobs afetados
  failPendingByConnection(connectionId: string, error: string, errorKind?: string): Promise<string[]>;
  failPendingByAccount(adAccountId: string, error: string, errorKind?: string): Promise<string[]>;
  getAccount(adAccountId: string): Promise<{ fb_account_id: string; connection: { id: string; name: string; kind: string; token_enc: string; app_secret_enc?: string | null } | null }>;
  markConnectionExpired(id: string, error: string): Promise<void>;
  getMedia(id: string): Promise<Pick<Media, "id" | "kind" | "storage_path"> | null>;
  downloadMedia(path: string): Promise<Buffer>;
  signedMediaUrl(path: string, seconds: number): Promise<string>;
  getMediaUpload(mediaId: string, adAccountId: string): Promise<MediaUpload | null>;
  saveMediaUpload(row: MediaUpload): Promise<void>;
  recomputeJob(id: string): Promise<BulkJob>;
  memberName(userId: string): Promise<string | null>;
  insertActivity(row: { user_id: string | null; actor_name?: string | null; action: string; target_type: string; target_id: string; result: "ok" | "erro"; detail: unknown }): Promise<void>;
}

const BUCKET = "media";
const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export function supabaseWorkerDb(): WorkerDb {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db: WorkerDb = {
    async claimNext(exclude) {
      const rows = ok(await sb.rpc("claim_bulk_item", { p_exclude: exclude })) as BulkItem[] | null;
      return rows?.[0] ?? null;
    },
    async getJob(id) {
      return ok(await sb.from("bulk_jobs").select("*").eq("id", id).single()) as BulkJob;
    },
    async getItem(id) {
      return ok(await sb.from("bulk_items").select("*").eq("id", id).maybeSingle()) as BulkItem | null;
    },
    async fbIdsTaken(candidates) {
      if (!candidates.length) return [];
      return (ok(await sb.from("bulk_items").select("fb_id").in("fb_id", candidates)) as { fb_id: string }[]).map((r) => r.fb_id);
    },
    async memberName(userId) {
      return (ok(await sb.from("members").select("name").eq("user_id", userId).maybeSingle()) as { name: string } | null)?.name ?? null;
    },
    async updateItem(id, claimToken, patch) {
      return (ok(await sb.from("bulk_items").update(patch).eq("id", id).eq("claim_token", claimToken!).select("id")) as unknown[]).length > 0;
    },
    async touch(id, claimToken) {
      return ok(await sb.rpc("touch_bulk_item", { p_id: id, p_token: claimToken })) === true;
    },
    async failDescendants(id, error, errorKind = "outro") {
      let parents = [id];
      while (parents.length) {
        const rows = ok(await sb.from("bulk_items").update({ status: "failed", error, error_kind: errorKind }).in("parent_id", parents).eq("status", "pending").select("id")) as { id: string }[];
        parents = rows.map((r) => r.id);
      }
    },
    async failPendingByConnection(connectionId, error, errorKind = "conexao") {
      const accs = (ok(await sb.from("ad_accounts").select("id").eq("connection_id", connectionId)) as { id: string }[]).map((a) => a.id);
      if (!accs.length) return [];
      const rows = ok(await sb.from("bulk_items").update({ status: "failed", error, error_kind: errorKind }).in("ad_account_id", accs).eq("status", "pending").select("job_id")) as { job_id: string }[];
      return [...new Set(rows.map((r) => r.job_id))];
    },
    async failPendingByAccount(adAccountId, error, errorKind = "permissao") {
      const rows = ok(await sb.from("bulk_items").update({ status: "failed", error, error_kind: errorKind }).eq("ad_account_id", adAccountId).eq("status", "pending").select("job_id")) as { job_id: string }[];
      return [...new Set(rows.map((r) => r.job_id))];
    },
    async getAccount(id) {
      const a = ok(await sb.from("ad_accounts").select("fb_account_id, connection_id").eq("id", id).single()) as { fb_account_id: string; connection_id: string | null };
      const connection = a.connection_id
        ? (ok(await sb.from("connections").select("id,name,kind,token_enc,app_secret_enc").eq("id", a.connection_id).maybeSingle()) as { id: string; name: string; kind: string; token_enc: string; app_secret_enc: string | null } | null)
        : null;
      return { fb_account_id: a.fb_account_id, connection };
    },
    async markConnectionExpired(id, error) {
      ok(await sb.from("connections").update({ status: "expired", last_error: error }).eq("id", id));
    },
    async getMedia(id) {
      return ok(await sb.from("media").select("id,kind,storage_path").eq("id", id).maybeSingle()) as Pick<Media, "id" | "kind" | "storage_path"> | null;
    },
    async downloadMedia(path) {
      const blob = ok(await sb.storage.from(BUCKET).download(path)) as Blob;
      return Buffer.from(await blob.arrayBuffer());
    },
    async signedMediaUrl(path, seconds) {
      return (ok(await sb.storage.from(BUCKET).createSignedUrl(path, seconds)) as { signedUrl: string }).signedUrl;
    },
    async getMediaUpload(mediaId, accId) {
      return ok(await sb.from("media_uploads").select("*").eq("media_id", mediaId).eq("ad_account_id", accId).maybeSingle()) as MediaUpload | null;
    },
    async saveMediaUpload(row) {
      ok(await sb.from("media_uploads").upsert(row, { onConflict: "media_id,ad_account_id" }));
    },
    async recomputeJob(id) {
      const rows = ok(await sb.rpc("recompute_bulk_job", { p_job: id })) as BulkJob[];
      return rows[0];
    },
    async insertActivity(row) {
      ok(await sb.from("activity_log").insert(row));
    },
  };
  return db;
}
