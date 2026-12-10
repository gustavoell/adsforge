import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { BulkItem, BulkJob, ConnectionAppSecret, Media, MediaUpload } from "@/lib/db-types";
import type { MetaError } from "@/lib/meta/client";
import { loadConnectionAppsWithSecrets, markAppFailure, markAppUsed, type ConnectionAppsDb } from "@/lib/meta/connection-apps";
import { resolveConnectionProxy, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ConnectionProxyColumns, ProxyConfig } from "@/lib/proxy/types";

export type ItemPatch = Partial<Pick<BulkItem, "status" | "fb_id" | "error" | "error_kind" | "attempts" | "next_attempt_at" | "needs_check" | "payload"
  | "error_code" | "error_subcode" | "error_user_title" | "error_user_msg" | "error_raw">>;

// Meta error detail (migration 0012); without a MetaError everything is null, so a previous attempt's detail doesn't linger
export const metaErrorDetail = (m?: MetaError | null) => ({
  error_code: m?.code || null, // 0 = network or timeout: not a Meta code
  error_subcode: m?.subcode ?? null,
  error_user_title: m?.userTitle ?? null,
  // userMessage falls back to the original message when Meta doesn't send error_user_msg: then it's already in error_raw
  error_user_msg: m?.raw && m.userMessage !== m.raw ? m.userMessage : null,
  error_raw: m?.raw ?? null,
});
const DETAIL_COLUMNS = Object.keys(metaErrorDetail());
// shortcut: a database without 0012 rejects the columns (42703 or PGRST204); writes without them and later writes skip them until the worker restarts.
// Remove once every database has 0012
let missing0012 = false;
async function writeWithFallback<R extends { error: { code?: string } | null }>(patch: object, write: (p: object) => PromiseLike<R>): Promise<R> {
  const withoutDetail = () => Object.fromEntries(Object.entries(patch).filter(([k]) => !DETAIL_COLUMNS.includes(k)));
  if (missing0012) return write(withoutDetail());
  const r = await write(patch);
  if (!["42703", "PGRST204"].includes(r.error?.code ?? "") || !Object.keys(patch).some((k) => DETAIL_COLUMNS.includes(k))) return r;
  missing0012 = true;
  console.warn("[worker] database without migration 0012: Meta error detail won't be saved");
  return write(withoutDetail());
}

// Everything the worker reads/writes. The Supabase implementation uses the service role (outside Next).
export interface WorkerDb {
  claimNext(excludeAccounts: string[]): Promise<BulkItem | null>;
  getJob(id: string): Promise<BulkJob>;
  getItem(id: string): Promise<BulkItem | null>;
  // of the candidates, the fb_ids some item (from any job) already uses
  fbIdsTaken(candidates: string[]): Promise<string[]>;
  // only writes if the item still belongs to this run (claim_token); returns whether it wrote
  updateItem(id: string, claimToken: string | null, patch: ItemPatch): Promise<boolean>;
  // heartbeat before each write to Meta: renews started_at; false = another claim took the item
  touch(id: string, claimToken: string | null): Promise<boolean>;
  failDescendants(id: string, error: string, errorKind?: string): Promise<void>;
  // returns the affected jobs
  failPendingByConnection(connectionId: string, error: string, errorKind?: string): Promise<string[]>;
  failPendingByAccount(adAccountId: string, error: string, errorKind?: string): Promise<string[]>;
  // also returns the parents (ad sets) of the stopped ads, for failEmptyParents
  failPendingByPage(adAccountId: string, pageId: string, error: string, errorKind?: string): Promise<{ jobs: string[]; parents: string[] }>;
  // of the given parents, fails the pending ones left without a live child (pending, running or created) and moves up to their parents:
  // creating them would leave empty objects at Meta. Only looks at the given parents, never the whole account (a test campaign has no children)
  failEmptyParents(parentIds: string[], error: string, errorKind?: string): Promise<string[]>;
  getAccount(adAccountId: string): Promise<{ fb_account_id: string; connection: { id: string; name: string; kind: string; token_enc: string; app_secret_enc?: string | null; app_id?: string | null; proxy?: ProxyConfig | null; apps?: ConnectionAppSecret[] } | null }>;
  markConnectionExpired(id: string, error: string): Promise<void>;
  markConnectionAppUsed?(id: string, at: string): Promise<void>;
  markConnectionAppError?(id: string, kind: "auth" | "rate_limit" | "error", error: string, at: string): Promise<void>;
  getMedia(id: string): Promise<Pick<Media, "id" | "kind" | "storage_path" | "thumbnail_media_id"> | null>;
  downloadMedia(path: string): Promise<Buffer>;
  signedMediaUrl(path: string, seconds: number): Promise<string>;
  getMediaUpload(mediaId: string, adAccountId: string): Promise<MediaUpload | null>;
  saveMediaUpload(row: MediaUpload): Promise<void>;
  recomputeJob(id: string): Promise<BulkJob>;
  memberName(userId: string): Promise<string | null>;
  insertActivity(row: { user_id: string | null; actor_name?: string | null; action: string; target_type: string; target_id: string; result: "ok" | "erro"; detail: unknown }): Promise<void>;
}

type CachedConnection = NonNullable<Awaited<ReturnType<WorkerDb["getAccount"]>>["connection"]>;
type ConnectionRow = ConnectionProxyColumns & { id: string; name: string; kind: string; token_enc: string; app_secret_enc: string | null; app_id: string | null };

const CONNECTION_COLUMNS =
  "id,name,kind,token_enc,app_secret_enc,app_id,proxy_mode,proxy_id,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_username_enc,custom_proxy_password_enc,custom_proxy_country,block_ip_leak";

// cache cap even without a version change: tokens stay encrypted, but the proxy holds decrypted credentials
export const CONNECTION_TTL_MS = 60_000;

const BUCKET = "media";
const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export function supabaseWorkerDb(): WorkerDb {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // bulk failure (cascade, connection, account): no Meta detail of its own
  const failedPatch = (error: string, error_kind: string) => ({ status: "failed", error, error_kind, ...metaErrorDetail() });

  // per-connection cache, valid while the version (worker_conta, migration 0029) doesn't change and within the TTL
  const connectionCache = new Map<string, { at: number; version: string; conn: CachedConnection }>();
  // a read started before an invalidation doesn't go into the cache: it could bring back an app that just failed
  let generation = 0;
  const invalidate = () => {
    generation++;
    connectionCache.clear();
  };
  async function loadConnection(id: string, version: string): Promise<CachedConnection | null> {
    const now = Date.now();
    for (const [k, c] of connectionCache) if (now - c.at >= CONNECTION_TTL_MS) connectionCache.delete(k);
    const cache = connectionCache.get(id);
    if (cache?.version === version) return cache.conn;
    const gen = generation;
    const row = ok(await sb.from("connections").select(CONNECTION_COLUMNS).eq("id", id).maybeSingle()) as ConnectionRow | null;
    if (!row) return null;
    const [proxy, apps] = await Promise.all([
      resolveConnectionProxy(sb as unknown as ProxyDbLike, row),
      loadConnectionAppsWithSecrets(sb as unknown as ConnectionAppsDb, row.id),
    ]);
    const conn: CachedConnection = { id: row.id, name: row.name, kind: row.kind, token_enc: row.token_enc, app_secret_enc: row.app_secret_enc, app_id: row.app_id, proxy, apps };
    if (gen === generation) connectionCache.set(id, { at: now, version: version, conn });
    return conn;
  }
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
      return (ok(await writeWithFallback(patch, (p) => sb.from("bulk_items").update(p).eq("id", id).eq("claim_token", claimToken!).select("id"))) as unknown[]).length > 0;
    },
    async touch(id, claimToken) {
      return ok(await sb.rpc("touch_bulk_item", { p_id: id, p_token: claimToken })) === true;
    },
    async failDescendants(id, error, errorKind = "outro") {
      let parents = [id];
      while (parents.length) {
        const rows = ok(await writeWithFallback(failedPatch(error, errorKind), (p) => sb.from("bulk_items").update(p).in("parent_id", parents).eq("status", "pending").select("id"))) as { id: string }[];
        parents = rows.map((r) => r.id);
      }
    },
    async failPendingByConnection(connectionId, error, errorKind = "conexao") {
      const rows = ok(await sb.rpc("fail_pending_by_connection", { p_connection: connectionId, p_error: error, p_error_kind: errorKind })) as { job_id: string }[] | null;
      return (rows ?? []).map((r) => r.job_id);
    },
    async failPendingByAccount(adAccountId, error, errorKind = "permissao") {
      const rows = ok(await writeWithFallback(failedPatch(error, errorKind), (p) => sb.from("bulk_items").update(p).eq("ad_account_id", adAccountId).eq("status", "pending").select("job_id"))) as { job_id: string }[];
      return [...new Set(rows.map((r) => r.job_id))];
    },
    async failPendingByPage(adAccountId, pageId, error, errorKind = "pagina_permissao") {
      const rows = ok(await writeWithFallback(failedPatch(error, errorKind), (p) => sb.from("bulk_items").update(p).eq("ad_account_id", adAccountId).eq("level", "ad").eq("status", "pending").eq("payload->>pageId", pageId).select("job_id,parent_id"))) as { job_id: string; parent_id: string | null }[];
      return { jobs: [...new Set(rows.map((r) => r.job_id))], parents: [...new Set(rows.flatMap((r) => (r.parent_id ? [r.parent_id] : [])))] };
    },
    async failEmptyParents(parentIds, error, errorKind = "cascata") {
      const jobs = new Set<string>();
      // PostgREST cuts each response at ~1000 rows: reads the live children in pages
      const withLiveChild = async (ids: string[]) => {
        const live = new Set<string>();
        for (let from = 0; ; from += 1000) {
          const r = ok(await sb.from("bulk_items").select("parent_id").in("parent_id", ids).in("status", ["pending", "running", "done"]).order("id").range(from, from + 999)) as { parent_id: string }[];
          for (const x of r) live.add(x.parent_id);
          if (r.length < 1000) return live;
        }
      };
      let ids = [...new Set(parentIds)];
      while (ids.length) {
        const next = new Set<string>();
        // in chunks: too long an id list overflows the PostgREST URL
        for (let i = 0; i < ids.length; i += 200) {
          // a job still being written (publishing) is left out: its children may not have been inserted yet
          const candidates = ok(await sb.from("bulk_items").select("id,bulk_jobs!inner(status)").in("id", ids.slice(i, i + 200)).eq("status", "pending").neq("bulk_jobs.status", "publishing")) as { id: string }[];
          if (!candidates.length) continue;
          const live = await withLiveChild(candidates.map((c) => c.id));
          const empty = candidates.map((c) => c.id).filter((id) => !live.has(id));
          if (!empty.length) continue;
          const rows = ok(await writeWithFallback(failedPatch(error, errorKind), (p) => sb.from("bulk_items").update(p).in("id", empty).eq("status", "pending").select("job_id,parent_id"))) as { job_id: string; parent_id: string | null }[];
          for (const r of rows) {
            jobs.add(r.job_id);
            if (r.parent_id) next.add(r.parent_id);
          }
        }
        ids = [...next];
      }
      return [...jobs];
    },
    async getAccount(id) {
      const a = ok(await sb.rpc("worker_conta", { p_account: id }).single()) as { fb_account_id: string; connection_id: string | null; versao: string | null };
      return { fb_account_id: a.fb_account_id, connection: a.connection_id ? await loadConnection(a.connection_id, a.versao ?? "") : null };
    },
    async markConnectionExpired(id, error) {
      ok(await sb.from("connections").update({ status: "expired", last_error: error }).eq("id", id));
    },
    async markConnectionAppUsed(id, at) {
      await markAppUsed(sb as unknown as ConnectionAppsDb, id, at).catch(() => {});
      // rotation picks the least recently used app: the cache follows the saved last_used_at
      for (const { conn } of connectionCache.values()) for (const app of conn.apps ?? []) if (app.id === id) Object.assign(app, { last_used_at: at, last_error: null });
    },
    async markConnectionAppError(id, kind, error, at) {
      await markAppFailure(sb as unknown as ConnectionAppsDb, id, kind, error, at).catch(() => {});
      // rate_limit only changes last_used_at, which is outside the version: without this rotation would put this app first again
      invalidate();
    },
    async getMedia(id) {
      return ok(await sb.from("media").select("id,kind,storage_path,thumbnail_media_id").eq("id", id).maybeSingle()) as Pick<Media, "id" | "kind" | "storage_path" | "thumbnail_media_id"> | null;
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
