import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { BulkItem, BulkJob, ConnectionAppSecret, Media, MediaUpload } from "@/lib/db-types";
import type { MetaError } from "@/lib/meta/client";
import { loadConnectionAppsWithSecrets, markAppFailure, markAppUsed, type ConnectionAppsDb } from "@/lib/meta/connection-apps";
import { resolveConnectionProxy, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ConnectionProxyColumns, ProxyConfig } from "@/lib/proxy/types";

export type ItemPatch = Partial<Pick<BulkItem, "status" | "fb_id" | "error" | "error_kind" | "attempts" | "next_attempt_at" | "needs_check" | "payload"
  | "error_code" | "error_subcode" | "error_user_title" | "error_user_msg" | "error_raw">>;

// detalhe do erro da Meta (migração 0012); sem MetaError fica tudo nulo, para não sobrar o de uma tentativa anterior
export const detalheDoErro = (m?: MetaError | null) => ({
  error_code: m?.code || null, // 0 = rede ou tempo esgotado: não é código da Meta
  error_subcode: m?.subcode ?? null,
  error_user_title: m?.userTitle ?? null,
  // userMessage cai na mensagem original quando a Meta não manda error_user_msg: aí ela já está em error_raw
  error_user_msg: m?.raw && m.userMessage !== m.raw ? m.userMessage : null,
  error_raw: m?.raw ?? null,
});
const DETALHE = Object.keys(detalheDoErro());
// shortcut: banco sem a 0012 recusa as colunas (42703 ou PGRST204); grava sem elas e as próximas já vão sem até o worker reiniciar.
// Tirar quando todos os bancos tiverem a 0012
let sem0012 = false;
async function gravar<R extends { error: { code?: string } | null }>(patch: object, write: (p: object) => PromiseLike<R>): Promise<R> {
  const sem = () => Object.fromEntries(Object.entries(patch).filter(([k]) => !DETALHE.includes(k)));
  if (sem0012) return write(sem());
  const r = await write(patch);
  if (!["42703", "PGRST204"].includes(r.error?.code ?? "") || !Object.keys(patch).some((k) => DETALHE.includes(k))) return r;
  sem0012 = true;
  console.warn("[worker] banco sem a migração 0012: o detalhe do erro da Meta não será gravado");
  return write(sem());
}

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
  // devolve também os pais (conjuntos) dos anúncios parados, para failEmptyParents
  failPendingByPage(adAccountId: string, pageId: string, error: string, errorKind?: string): Promise<{ jobs: string[]; parents: string[] }>;
  // dos pais dados, falha os pendentes que ficaram sem filho vivo (pendente, rodando ou criado) e sobe para os pais deles:
  // criá-los deixaria objetos vazios na Meta. Só olha os pais dados, nunca a conta inteira (campanha de teste não tem filhos)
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

type Conexao = NonNullable<Awaited<ReturnType<WorkerDb["getAccount"]>>["connection"]>;
type LinhaConexao = ConnectionProxyColumns & { id: string; name: string; kind: string; token_enc: string; app_secret_enc: string | null; app_id: string | null };

const COLUNAS_CONEXAO =
  "id,name,kind,token_enc,app_secret_enc,app_id,proxy_mode,proxy_id,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_username_enc,custom_proxy_password_enc,custom_proxy_country,block_ip_leak";

// teto do cache mesmo sem mudança de versão: tokens ficam cifrados, mas o proxy guarda credenciais decifradas
export const CONEXAO_TTL_MS = 60_000;

const BUCKET = "media";
const ok = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

export function supabaseWorkerDb(): WorkerDb {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // falha em massa (cascata, conexão, conta): sem detalhe próprio da Meta
  const falha = (error: string, error_kind: string) => ({ status: "failed", error, error_kind, ...detalheDoErro() });

  // cache por conexão, válido enquanto a versão (worker_conta, migração 0029) não muda e dentro do TTL
  const conexoes = new Map<string, { em: number; versao: string; conn: Conexao }>();
  // leitura iniciada antes de uma invalidação não entra no cache: poderia trazer um app que acabou de falhar
  let geracao = 0;
  const invalidar = () => {
    geracao++;
    conexoes.clear();
  };
  async function conexao(id: string, versao: string): Promise<Conexao | null> {
    const agora = Date.now();
    for (const [k, c] of conexoes) if (agora - c.em >= CONEXAO_TTL_MS) conexoes.delete(k);
    const cache = conexoes.get(id);
    if (cache?.versao === versao) return cache.conn;
    const ger = geracao;
    const row = ok(await sb.from("connections").select(COLUNAS_CONEXAO).eq("id", id).maybeSingle()) as LinhaConexao | null;
    if (!row) return null;
    const [proxy, apps] = await Promise.all([
      resolveConnectionProxy(sb as unknown as ProxyDbLike, row),
      loadConnectionAppsWithSecrets(sb as unknown as ConnectionAppsDb, row.id),
    ]);
    const conn: Conexao = { id: row.id, name: row.name, kind: row.kind, token_enc: row.token_enc, app_secret_enc: row.app_secret_enc, app_id: row.app_id, proxy, apps };
    if (ger === geracao) conexoes.set(id, { em: agora, versao, conn });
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
      return (ok(await gravar(patch, (p) => sb.from("bulk_items").update(p).eq("id", id).eq("claim_token", claimToken!).select("id"))) as unknown[]).length > 0;
    },
    async touch(id, claimToken) {
      return ok(await sb.rpc("touch_bulk_item", { p_id: id, p_token: claimToken })) === true;
    },
    async failDescendants(id, error, errorKind = "outro") {
      let parents = [id];
      while (parents.length) {
        const rows = ok(await gravar(falha(error, errorKind), (p) => sb.from("bulk_items").update(p).in("parent_id", parents).eq("status", "pending").select("id"))) as { id: string }[];
        parents = rows.map((r) => r.id);
      }
    },
    async failPendingByConnection(connectionId, error, errorKind = "conexao") {
      const rows = ok(await sb.rpc("fail_pending_by_connection", { p_connection: connectionId, p_error: error, p_error_kind: errorKind })) as { job_id: string }[] | null;
      return (rows ?? []).map((r) => r.job_id);
    },
    async failPendingByAccount(adAccountId, error, errorKind = "permissao") {
      const rows = ok(await gravar(falha(error, errorKind), (p) => sb.from("bulk_items").update(p).eq("ad_account_id", adAccountId).eq("status", "pending").select("job_id"))) as { job_id: string }[];
      return [...new Set(rows.map((r) => r.job_id))];
    },
    async failPendingByPage(adAccountId, pageId, error, errorKind = "pagina_permissao") {
      const rows = ok(await gravar(falha(error, errorKind), (p) => sb.from("bulk_items").update(p).eq("ad_account_id", adAccountId).eq("level", "ad").eq("status", "pending").eq("payload->>pageId", pageId).select("job_id,parent_id"))) as { job_id: string; parent_id: string | null }[];
      return { jobs: [...new Set(rows.map((r) => r.job_id))], parents: [...new Set(rows.flatMap((r) => (r.parent_id ? [r.parent_id] : [])))] };
    },
    async failEmptyParents(parentIds, error, errorKind = "cascata") {
      const jobs = new Set<string>();
      // o PostgREST corta cada resposta em ~1000 linhas: lê os filhos vivos em páginas
      const comFilhoVivo = async (ids: string[]) => {
        const vivos = new Set<string>();
        for (let de = 0; ; de += 1000) {
          const r = ok(await sb.from("bulk_items").select("parent_id").in("parent_id", ids).in("status", ["pending", "running", "done"]).order("id").range(de, de + 999)) as { parent_id: string }[];
          for (const x of r) vivos.add(x.parent_id);
          if (r.length < 1000) return vivos;
        }
      };
      let ids = [...new Set(parentIds)];
      while (ids.length) {
        const proximos = new Set<string>();
        // em blocos: lista de ids grande demais estoura a URL do PostgREST
        for (let i = 0; i < ids.length; i += 200) {
          // lote ainda em gravação (publishing) fica de fora: os filhos dele podem não ter sido inseridos ainda
          const cand = ok(await sb.from("bulk_items").select("id,bulk_jobs!inner(status)").in("id", ids.slice(i, i + 200)).eq("status", "pending").neq("bulk_jobs.status", "publishing")) as { id: string }[];
          if (!cand.length) continue;
          const vivos = await comFilhoVivo(cand.map((c) => c.id));
          const vazios = cand.map((c) => c.id).filter((id) => !vivos.has(id));
          if (!vazios.length) continue;
          const rows = ok(await gravar(falha(error, errorKind), (p) => sb.from("bulk_items").update(p).in("id", vazios).eq("status", "pending").select("job_id,parent_id"))) as { job_id: string; parent_id: string | null }[];
          for (const r of rows) {
            jobs.add(r.job_id);
            if (r.parent_id) proximos.add(r.parent_id);
          }
        }
        ids = [...proximos];
      }
      return [...jobs];
    },
    async getAccount(id) {
      const a = ok(await sb.rpc("worker_conta", { p_account: id }).single()) as { fb_account_id: string; connection_id: string | null; versao: string | null };
      return { fb_account_id: a.fb_account_id, connection: a.connection_id ? await conexao(a.connection_id, a.versao ?? "") : null };
    },
    async markConnectionExpired(id, error) {
      ok(await sb.from("connections").update({ status: "expired", last_error: error }).eq("id", id));
    },
    async markConnectionAppUsed(id, at) {
      await markAppUsed(sb as unknown as ConnectionAppsDb, id, at).catch(() => {});
      // o rodízio escolhe o app usado há mais tempo: o cache acompanha o last_used_at gravado
      for (const { conn } of conexoes.values()) for (const app of conn.apps ?? []) if (app.id === id) Object.assign(app, { last_used_at: at, last_error: null });
    },
    async markConnectionAppError(id, kind, error, at) {
      await markAppFailure(sb as unknown as ConnectionAppsDb, id, kind, error, at).catch(() => {});
      // rate_limit só muda last_used_at, que fica fora da versão: sem isto o rodízio voltaria a pôr este app na frente
      invalidar();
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
