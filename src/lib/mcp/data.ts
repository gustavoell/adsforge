import type { SupabaseClient } from "@supabase/supabase-js";
import { canAct, type Role } from "@/lib/auth/permissions";
import { ACTIVE_JOB } from "@/lib/bulk/queue";
import { accountsWithIssues, spDay, buildAlerts } from "@/lib/dashboard";

// MCP server reads. They run with the admin client (the key has no session), so the scoping RLS would do
// is done here: the owner sees everything; manager and viewer, only the granted accounts (canView) and their jobs or the ones they created.
// No token, secret or Meta payload in the responses.
export type McpMember = { userId: string; role: Role; allowedAccountIds: Set<string> };
type Db = SupabaseClient;

// error the assistant may read (the others become a generic message)
export class ToolError extends Error {}

const ok = <T>({ data, error }: { data: T | null; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data as T;
};
// null = no scoping (owner)
const scopedAccountIds = (me: McpMember): string[] | null => (me.role === "dono" ? null : [...me.allowedAccountIds]);

type AccountRow = { id: string; name: string; nickname: string | null; fb_account_id: string; currency: string | null; timezone: string | null; status: string | null; payment_state: string | null; archived: boolean; last_sync_at: string | null };

async function visibleAccounts(db: Db, me: McpMember): Promise<AccountRow[]> {
  const ids = scopedAccountIds(me);
  let q = db.from("ad_accounts").select("id,name,nickname,fb_account_id,currency,timezone,status,payment_state,archived,last_sync_at").order("name");
  if (ids) q = q.in("id", ids);
  return ok(await q) as AccountRow[];
}

export async function listAccounts(db: Db, me: McpMember, { incluirArquivadas: includeArchived = false } = {}) {
  const accounts = (await visibleAccounts(db, me)).filter((c) => includeArchived || !c.archived);
  return {
    contas: accounts.map((c) => ({
      id: c.id, nome: c.nickname || c.name, nome_facebook: c.name, id_facebook: c.fb_account_id, moeda: c.currency, fuso: c.timezone,
      status: c.status, pagamento: c.payment_state, arquivada: c.archived, ultima_sincronizacao: c.last_sync_at, pode_agir: canAct(me.role, c.id, me.allowedAccountIds),
    })),
  };
}

type JobRow = { id: string; name: string; status: string; total: number; done: number; failed: number; created_by: string | null; created_at: string; deleted_at: string | null };
const JOB_COLUMNS = "id,name,status,total,done,failed,created_by,created_at,deleted_at";
type JobFilter = { status?: string[]; trash?: boolean; failedSince?: string; limit: number };

// same jobs bulk_jobs RLS would show: owner, creator, or with an item in a visible account
async function visibleJobs(db: Db, me: McpMember, f: JobFilter): Promise<JobRow[]> {
  const query = (sel: string) => {
    let q = db.from("bulk_jobs").select(sel);
    if (f.status?.length) q = q.in("status", f.status);
    if (!f.trash) q = q.is("deleted_at", null);
    if (f.failedSince) q = q.gt("failed", 0).gte("created_at", f.failedSince);
    return q.order("created_at", { ascending: false }).limit(f.limit);
  };
  const ids = scopedAccountIds(me);
  if (!ids) return ok(await query(JOB_COLUMNS)) as unknown as JobRow[];
  const [mine, fromAccounts] = await Promise.all([
    query(JOB_COLUMNS).eq("created_by", me.userId),
    query(`${JOB_COLUMNS},bulk_items!inner(ad_account_id)`).in("bulk_items.ad_account_id", ids).limit(1, { referencedTable: "bulk_items" }),
  ]);
  const byId = new Map<string, JobRow>();
  for (const l of [...(ok(mine) as unknown as JobRow[]), ...(ok(fromAccounts) as unknown as JobRow[])]) byId.set(l.id, l);
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, f.limit);
}

const jobOut = (l: JobRow) => ({ id: l.id, nome: l.name, status: l.status, total: l.total, concluidos: l.done, falhas: l.failed, criado_em: l.created_at, na_lixeira: !!l.deleted_at });

export async function listJobs(db: Db, me: McpMember, { status, limite: limit = 50, incluirLixeira: includeTrash = false }: { status?: string[]; limite?: number; incluirLixeira?: boolean } = {}) {
  return { lotes: (await visibleJobs(db, me, { status, trash: includeTrash, limit: limit })).map(jobOut) };
}

// shortcut: up to 1000 items per job (PostgREST cuts there), paginate if a bigger job shows up
export async function getJobDetail(db: Db, me: McpMember, id: string) {
  const ids = scopedAccountIds(me);
  const l = ok(await db.from("bulk_jobs").select(JOB_COLUMNS).eq("id", id).maybeSingle()) as JobRow | null;
  let q = db.from("bulk_items").select("id,level,parent_id,seq,name,status,fb_id,error,ad_account_id").eq("job_id", id).order("seq").limit(1000);
  if (ids) q = q.in("ad_account_id", ids);
  const items = l ? (ok(await q) as { id: string; level: string; parent_id: string | null; seq: number; name: string; status: string; fb_id: string | null; error: string | null; ad_account_id: string }[]) : [];
  if (!l || (ids && l.created_by !== me.userId && !items.length)) throw new ToolError("Lote não encontrado.");
  return {
    lote: jobOut(l),
    itens: items.map((i) => ({ id: i.id, nivel: i.level, pai: i.parent_id, nome: i.name, status: i.status, id_facebook: i.fb_id, erro: i.error, conta: i.ad_account_id })),
  };
}

// AdsForge doesn't store Meta's campaigns: the "synced" ones are those it published (campaign item created, with a Facebook id)
export async function listCampaigns(db: Db, me: McpMember, { conta: account, limite: limit = 100 }: { conta?: string; limite?: number } = {}) {
  const ids = scopedAccountIds(me);
  if (account && ids && !ids.includes(account)) throw new ToolError("Conta não encontrada.");
  let q = db.from("bulk_items").select("fb_id,name,ad_account_id,job_id,started_at").eq("level", "campaign").eq("status", "done").not("fb_id", "is", null)
    .order("started_at", { ascending: false }).limit(limit);
  if (account) q = q.eq("ad_account_id", account);
  else if (ids) q = q.in("ad_account_id", ids);
  const [rows, accounts] = await Promise.all([q.then(ok), visibleAccounts(db, me)]);
  const nameById = new Map(accounts.map((c) => [c.id, c.nickname || c.name]));
  return {
    campanhas: (rows as { fb_id: string; name: string; ad_account_id: string; job_id: string; started_at: string | null }[])
      .map((c) => ({ id_facebook: c.fb_id, nome: c.name, conta: c.ad_account_id, nome_conta: nameById.get(c.ad_account_id) ?? null, lote: c.job_id, criada_em: c.started_at })),
  };
}

// same numbers as the Dashboard (src/app/(app)/dashboard/page.tsx), scoped to the member's accounts
export async function dashboardSummary(db: Db, me: McpMember, now = new Date()) {
  const ids = scopedAccountIds(me);
  const since = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const today = new Date(`${spDay(now)}T00:00:00-03:00`).toISOString(); // São Paulo has no daylight saving time
  const items = (level: "ad" | "campaign", status: string, from?: string) => {
    let q = db.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", level).eq("status", status);
    if (from) q = q.gte("started_at", from);
    if (ids) q = q.in("ad_account_id", ids);
    return q.then((r) => { if (r.error) throw new Error(r.error.message); return r.count ?? 0; });
  };
  const [accounts, connections, campaignsToday, adsToday, campaignsWeek, okAds, failedAds, queued, failed24h] = await Promise.all([
    visibleAccounts(db, me),
    db.from("connections").select("status").then(ok) as Promise<{ status: string }[]>,
    items("campaign", "done", today), items("ad", "done", today), items("campaign", "done", since(7)), items("ad", "done"), items("ad", "failed"),
    visibleJobs(db, me, { status: [...ACTIVE_JOB], trash: true, limit: 1000 }),
    visibleJobs(db, me, { failedSince: since(1), limit: 1000 }),
  ]);
  const live = accounts.filter((c) => !c.archived);
  const processed = okAds + failedAds;
  return {
    contas: { ativas: live.filter((c) => c.status === "ativa").length, total: live.length, com_problema: accountsWithIssues(live) },
    produtividade: { campanhas_hoje: campaignsToday, anuncios_hoje: adsToday, campanhas_7_dias: campaignsWeek },
    aprovacao: { taxa_percentual: processed ? Math.round((okAds / processed) * 100) : 0, anuncios_criados: okAds, anuncios_com_falha: failedAds },
    lotes_na_fila: queued.length,
    alertas: buildAlerts(connections, live, failed24h.length).map((a) => ({ tipo: a.tone, texto: a.t })),
  };
}
