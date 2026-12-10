import type { BulkItem, BulkJob, ConnectionAppSecret, MediaUpload } from "@/lib/db-types";
import { detalheDoErro, type WorkerDb } from "../worker/db";

type Conn = { id: string; name: string; token_enc: string; status: string; last_error: string | null; kind?: string; app_secret_enc?: string | null };
type Acc = { id: string; fb_account_id: string; connection_id: string | null };
type MediaRow = { id: string; kind: "image" | "video"; storage_path: string; thumbnail_media_id?: string | null };

// banco em memória com o mesmo comportamento que a implementação Supabase promete
export function fakeDb(now: () => Date) {
  const s = {
    jobs: [] as BulkJob[],
    items: [] as BulkItem[],
    conns: [] as Conn[],
    connApps: [] as ConnectionAppSecret[],
    accounts: [] as Acc[],
    media: [] as MediaRow[],
    uploads: [] as MediaUpload[],
    activity: [] as Record<string, unknown>[],
    downloads: [] as string[],
  };
  let claims = 0;
  const item = (id: string) => s.items.find((i) => i.id === id)!;
  const db: WorkerDb = {
    async claimNext(exclude) {
      const t = now().getTime();
      const jobOf = (i: BulkItem) => s.jobs.find((j) => j.id === i.job_id)!;
      const ok = s.items
        .filter((i) => !exclude.includes(i.ad_account_id) && !["canceled", "draft", "publishing"].includes(jobOf(i).status))
        .filter((i) => !i.parent_id || item(i.parent_id).status === "done")
        .filter((i) =>
          (i.status === "pending" && (!i.next_attempt_at || Date.parse(i.next_attempt_at) <= t)) ||
          (i.status === "running" && !!i.started_at && Date.parse(i.started_at) < t - 10 * 60_000))
        .filter((i) => s.items.filter((r) => r.ad_account_id === i.ad_account_id && r.status === "running" &&
          !!r.started_at && Date.parse(r.started_at) >= t - 10 * 60_000).length < 2)
        .sort((a, b) => jobOf(a).created_at.localeCompare(jobOf(b).created_at) || a.seq - b.seq)[0];
      if (!ok) return null;
      ok.needs_check = ok.needs_check || ok.status === "running";
      ok.status = "running";
      ok.started_at = now().toISOString();
      ok.claim_token = `claim${++claims}`;
      return structuredClone(ok);
    },
    async getJob(id) { return structuredClone(s.jobs.find((j) => j.id === id)!); },
    async getItem(id) { return structuredClone(s.items.find((i) => i.id === id) ?? null); },
    async fbIdsTaken(c) { return s.items.filter((i) => i.fb_id && c.includes(i.fb_id)).map((i) => i.fb_id!); },
    async memberName(uid) { return uid ? `Nome ${uid}` : null; },
    async updateItem(id, tok, patch) {
      if (item(id).claim_token !== tok) return false;
      Object.assign(item(id), structuredClone(patch));
      return true;
    },
    async touch(id, tok) {
      const i = item(id);
      if (i.claim_token !== tok || i.status !== "running") return false;
      i.started_at = now().toISOString();
      return true;
    },
    async failDescendants(id, error, errorKind = "outro") {
      for (const c of s.items.filter((i) => i.parent_id === id && i.status === "pending")) {
        Object.assign(c, { status: "failed", error, error_kind: errorKind, ...detalheDoErro() });
        await db.failDescendants(c.id, error, errorKind);
      }
    },
    async failPendingByConnection(connectionId, error, errorKind = "conexao") {
      const accs = s.accounts.filter((a) => a.connection_id === connectionId).map((a) => a.id);
      const hit = s.items.filter((i) => i.status === "pending" && accs.includes(i.ad_account_id));
      for (const i of hit) Object.assign(i, { status: "failed", error, error_kind: errorKind, ...detalheDoErro() });
      return [...new Set(hit.map((i) => i.job_id))];
    },
    async failPendingByAccount(adAccountId, error, errorKind = "permissao") {
      const hit = s.items.filter((i) => i.status === "pending" && i.ad_account_id === adAccountId);
      for (const i of hit) Object.assign(i, { status: "failed", error, error_kind: errorKind, ...detalheDoErro() });
      return [...new Set(hit.map((i) => i.job_id))];
    },
    async failPendingByPage(adAccountId, pageId, error, errorKind = "pagina_permissao") {
      const hit = s.items.filter((i) => i.status === "pending" && i.level === "ad" && i.ad_account_id === adAccountId && (i.payload as { pageId?: string }).pageId === pageId);
      for (const i of hit) Object.assign(i, { status: "failed", error, error_kind: errorKind, ...detalheDoErro() });
      return { jobs: [...new Set(hit.map((i) => i.job_id))], parents: [...new Set(hit.flatMap((i) => (i.parent_id ? [i.parent_id] : [])))] };
    },
    async failEmptyParents(parentIds, error, errorKind = "cascata") {
      const jobs = new Set<string>();
      let ids = [...new Set(parentIds)];
      while (ids.length) {
        const proximos = new Set<string>();
        for (const p of s.items.filter((i) => ids.includes(i.id) && i.status === "pending" && s.jobs.find((j) => j.id === i.job_id)?.status !== "publishing")) {
          if (s.items.some((c) => c.parent_id === p.id && ["pending", "running", "done"].includes(c.status))) continue;
          Object.assign(p, { status: "failed", error, error_kind: errorKind, ...detalheDoErro() });
          jobs.add(p.job_id);
          if (p.parent_id) proximos.add(p.parent_id);
        }
        ids = [...proximos];
      }
      return [...jobs];
    },
    async getAccount(id) {
      const a = s.accounts.find((x) => x.id === id)!;
      const c = s.conns.find((x) => x.id === a.connection_id);
      const apps = c ? s.connApps.filter((app) => app.connection_id === c.id) : [];
      return { fb_account_id: a.fb_account_id, connection: c ? { id: c.id, name: c.name, kind: c.kind ?? "profile", token_enc: c.token_enc, app_secret_enc: c.app_secret_enc ?? null, apps } : null };
    },
    async markConnectionExpired(id, error) { Object.assign(s.conns.find((c) => c.id === id)!, { status: "expired", last_error: error }); },
    async markConnectionAppUsed(id, at) {
      const app = s.connApps.find((a) => a.id === id);
      if (app) Object.assign(app, { last_used_at: at, last_error: null });
    },
    async markConnectionAppError(id, kind, error, at) {
      const app = s.connApps.find((a) => a.id === id);
      if (!app) return;
      Object.assign(app, {
        last_error: error,
        last_used_at: at,
        ...(kind === "auth" ? { status: "expired" } : kind === "error" ? { status: "error" } : {}),
      });
    },
    async getMedia(id) { const m = s.media.find((x) => x.id === id); return m ? { thumbnail_media_id: null, ...m } : null; },
    async downloadMedia(path) { s.downloads.push(path); return Buffer.from("img"); },
    async signedMediaUrl(path, sec) { return `https://storage.test/${path}?exp=${sec}`; },
    async getMediaUpload(mediaId, accId) { return s.uploads.find((u) => u.media_id === mediaId && u.ad_account_id === accId) ?? null; },
    async saveMediaUpload(row) {
      s.uploads = s.uploads.filter((u) => !(u.media_id === row.media_id && u.ad_account_id === row.ad_account_id));
      s.uploads.push(row);
    },
    async recomputeJob(id) {
      const j = s.jobs.find((x) => x.id === id)!;
      const its = s.items.filter((i) => i.job_id === id);
      const done = its.filter((i) => i.status === "done").length;
      const failed = its.filter((i) => i.status === "failed").length;
      const open = its.filter((i) => i.status === "pending" || i.status === "running").length;
      Object.assign(j, {
        done, failed,
        status: j.status === "canceled" ? "canceled" : open ? "running" : !failed ? "done" : !done ? "failed" : "partial",
      });
      return structuredClone(j);
    },
    async insertActivity(row) { s.activity.push(row); },
  };
  return { db, s };
}

let n = 0;
export function mkItem(p: Partial<BulkItem> & Pick<BulkItem, "job_id" | "ad_account_id" | "level">): BulkItem {
  n++;
  return {
    id: `item${n}`, parent_id: null, seq: n, name: `nome ${n}`, payload: {}, status: "pending", fb_id: null, error: null,
    attempts: 0, next_attempt_at: null, started_at: null, claim_token: null, error_kind: null, needs_check: false, ...p,
  };
}
