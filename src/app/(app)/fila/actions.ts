"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { canTrash, jobActionAllowed, normalizeKind, TRASHABLE, isStuckPublishing, RETRY_RESET } from "@/lib/bulk/queue";
import type { BulkItem } from "@/lib/db-types";
import type { ExportItem } from "@/lib/queue";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
type Ctx = { me: Awaited<ReturnType<typeof requireMember>>; sb: Awaited<ReturnType<typeof createClient>>; job: { id: string; status: string; publishing_at: string | null; deleted_at: string | null } };

// only the creator or the owner touch the job (RLS re-checks); viewer never
async function ownJob(jobId: string, allowDeleted = false): Promise<Ctx | string> {
  const me = await requireMember();
  if (me.role === "visualizador") return "Você não tem permissão para esta ação.";
  if (!z.uuid().safeParse(jobId).success) return "Lote inválido.";
  const sb = await createClient();
  const { data: job } = await sb.from("bulk_jobs").select("id,status,created_by,publishing_at,deleted_at").eq("id", jobId).maybeSingle();
  if (!job) return "Lote não encontrado.";
  if (me.role !== "dono" && job.created_by !== me.userId) return "Só quem criou o lote (ou o dono) pode fazer isso.";
  if (!jobActionAllowed(job.deleted_at, allowDeleted)) return "Este lote está na lixeira. Restaure-o para continuar.";
  return { me, sb, job: job as Ctx["job"] };
}

async function run(action: string, jobId: string, body: (c: Ctx) => Promise<string | null>, allowDeleted = false): Promise<R> {
  const c = await ownJob(jobId, allowDeleted);
  let error: string | null = typeof c === "string" ? c : null;
  if (typeof c !== "string") {
    try { error = await body(c); } catch (e) { error = e instanceof Error ? e.message : "Falha inesperada."; }
  }
  await logActivity({ action, targetType: "bulk_job", targetId: jobId, result: error ? "erro" : "ok", detail: error ? { error } : undefined });
  return error ? { ok: false, error } : { ok: true };
}

export async function retryFailed(jobId: string): Promise<R> {
  return run("lote.retentar", jobId, async ({ me, job }) => {
    if (!["done", "partial", "failed"].includes(job.status)) return "Só dá para tentar de novo quando o lote terminou.";
    // service role: only failed items of this job, in accounts where the requester can act
    const { data: failedItems, error: e0 } = await admin().from("bulk_items").select("id,ad_account_id").eq("job_id", jobId).eq("status", "failed");
    if (e0) return "Não foi possível reenfileirar os itens.";
    const ids = (failedItems ?? []).filter((i) => canAct(me.role, i.ad_account_id, me.allowedAccountIds)).map((i) => i.id);
    if (!ids.length) return "Não há itens com falha que você possa reenfileirar.";
    const { data, error } = await admin().from("bulk_items").update({ ...RETRY_RESET }).eq("job_id", jobId).eq("status", "failed").in("id", ids).select("id");
    if (error) return "Não foi possível reenfileirar os itens.";
    if (!data?.length) return "Não há itens com falha que você possa reenfileirar.";
    const { error: e2 } = await admin().rpc("recompute_bulk_job", { p_job: jobId });
    return e2 ? "Itens reenfileirados, mas não foi possível atualizar o lote; recarregue a página." : null;
  });
}

export async function cancelJob(jobId: string): Promise<R> {
  return run("lote.cancelar", jobId, async ({ sb }) => {
    // job first: the worker ignores a canceled job; items in progress finish on their own
    const { data, error } = await sb.from("bulk_jobs").update({ status: "canceled" }).eq("id", jobId).in("status", ["queued", "running"]).is("deleted_at", null).select("id");
    if (error || !data?.length) return "Só dá para cancelar lotes na fila ou em andamento.";
    const { error: e2 } = await admin().from("bulk_items").update({ status: "canceled" }).eq("job_id", jobId).eq("status", "pending");
    return e2 ? "Lote cancelado, mas alguns itens pendentes não foram marcados." : null;
  });
}

// trash: stopped job, creator or owner (RLS re-checks); restoring clears deleted_at
export async function moveToTrash(jobId: string): Promise<R> {
  return run("lote.lixeira", jobId, async ({ sb, job }) => {
    if (!canTrash(job.status)) return "Só dá para mover para a lixeira lotes que não estão na fila nem em andamento.";
    const { data, error } = await sb.from("bulk_jobs").update({ deleted_at: new Date().toISOString() }).eq("id", jobId).in("status", [...TRASHABLE]).is("deleted_at", null).select("id");
    return error || !data?.length ? "Não foi possível mover o lote para a lixeira." : null;
  });
}

export async function restoreJob(jobId: string): Promise<R> {
  return run("lote.restaurar", jobId, async ({ sb, job }) => {
    if (!job.deleted_at || !canTrash(job.status)) return "Este lote não pode ser restaurado.";
    const { data, error } = await sb.from("bulk_jobs").update({ deleted_at: null }).eq("id", jobId).in("status", [...TRASHABLE]).not("deleted_at", "is", null).select("id");
    return error || !data?.length ? "Não foi possível restaurar o lote." : null;
  }, true);
}

export async function backToDraft(jobId: string): Promise<R> {
  return run("lote.voltar_rascunho", jobId, async ({ sb, job }) => {
    if (!isStuckPublishing(job.status, job.publishing_at)) return "O lote só pode voltar a rascunho depois de 5 minutos publicando.";
    // service role: an account the user no longer sees also has items to delete
    const { error } = await admin().from("bulk_items").delete().eq("job_id", jobId);
    if (error) return "Não foi possível apagar os itens do lote; ele continua em \"publicando\".";
    const { count } = await admin().from("bulk_items").select("id", { count: "exact", head: true }).eq("job_id", jobId);
    if (count !== 0) return "Alguns itens não puderam ser apagados; ele continua em \"publicando\".";
    const { data } = await sb.from("bulk_jobs").update({ status: "draft", publishing_at: null }).eq("id", jobId).eq("status", "publishing").select("id");
    return data?.length ? null : "O lote mudou de estado; recarregue a página.";
  });
}

// free label of the job (up to 280); empty text removes the note. A job in the trash refuses, like the other actions
export async function saveNote(jobId: string, note: string | null): Promise<R> {
  const v = z.string().max(280).nullable().safeParse(note);
  if (!v.success) return { ok: false, error: "A nota interna tem no máximo 280 caracteres." };
  return run("lote.nota", jobId, async ({ sb, job }) => {
    const { data, error } = await sb.from("bulk_jobs").update({ internal_note: v.data?.trim() || null }).eq("id", job.id).select("id");
    return error || !data?.length ? "Não foi possível salvar a nota interna" : null;
  });
}

// new draft with a job's configuration (any status); creator or owner, like the other job actions
export async function reuseConfig(jobId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const c = await ownJob(jobId);
  let id: string | null = null;
  let error: string | null = typeof c === "string" ? c : null;
  if (typeof c !== "string") {
    const { data: src } = await c.sb.from("bulk_jobs").select("name,config,is_warmup_test").eq("id", jobId).maybeSingle();
    if (!src) error = "Lote não encontrado.";
    else {
      const { data, error: e } = await c.sb.from("bulk_jobs").insert({
        name: `Cópia de ${src.name}`.slice(0, 120), config: src.config, status: "draft", created_by: c.me.userId,
        is_warmup_test: Boolean((src as { is_warmup_test?: boolean }).is_warmup_test),
      }).select("id").single();
      if (e || !data) error = "Não foi possível criar o rascunho.";
      else id = data.id as string;
    }
  }
  await logActivity({ action: "lote.reutilizar", targetType: "bulk_job", targetId: id ?? jobId, result: error ? "erro" : "ok", detail: { origem: jobId } });
  return error || !id ? { ok: false, error: error ?? "Falha inesperada." } : { ok: true, id };
}

// PostgREST cuts at ~1000 rows per response: reads in pages (up to 20k items), like the queue page
async function inPages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code?: string } | null }>) {
  const lines: T[] = [];
  for (let p = 0; p < 20; p++) {
    const { data, error } = await read(p * 1000, p * 1000 + 999);
    if (error) return { data: null, error };
    lines.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return { data: lines, error: null };
}

// items of the requested jobs, only what RLS lets the member see (the CSV is built in the browser); failedOnly filters in the database
export async function itemsForExport(jobIds: string[], failedOnly = false): Promise<{ ok: true; items: ExportItem[] } | { ok: false; error: string }> {
  await requireMember();
  const ids = z.array(z.uuid()).max(200).safeParse(jobIds);
  if (!ids.success || !ids.data.length) return { ok: false, error: "Nenhum lote para exportar." };
  const sb = await createClient();
  const [{ data: jobs }, { data: accts }, { data: items, error }] = await Promise.all([
    sb.from("bulk_jobs").select("id,name").in("id", ids.data),
    sb.from("ad_accounts").select("id,name"),
    // unique order across jobs (seq repeats in each one): otherwise pages skip or repeat items
    inPages((from, to) => {
      const q = sb.from("bulk_items").select("job_id,level,name,status,error,error_kind,ad_account_id,seq").in("job_id", ids.data);
      return (failedOnly ? q.eq("status", "failed") : q).order("job_id").order("seq").order("id").range(from, to);
    }),
  ]);
  if (error) return { ok: false, error: "Não foi possível ler os itens." };
  const job = new Map((jobs ?? []).map((j) => [j.id as string, j.name as string]));
  const acct = new Map((accts ?? []).map((a) => [a.id as string, a.name as string]));
  return { ok: true, items: (items ?? []).map((i) => ({ job: job.get(i.job_id) ?? "", level: i.level, name: i.name, account: acct.get(i.ad_account_id) ?? "", status: i.status, error: i.error, errorKind: normalizeKind(i.error_kind) })) };
}

// job items for the "Detalhes do processamento" tree and the "Detalhes da fila" panel (opens instantly, without reloading the page; the page
// uses the same for the job opened via ?job=); RLS limits it to what the member sees. fbId (ID on Meta), act (the account's act_…), page (the ad's
// page), media (source media) and startedAt feed the item popover, the page pill, "Contas envolvidas", "Por mídia",
// "Criativos" and the panel dates, as in the reference; code/subcode/userTitle/userMsg/raw (Meta error) and attempts go to the
// error dialog and the Erros tab
type PageRef = { id: string; name: string; picture: string | null };
export type JobItem = {
  id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string; accountId: string; parentId: string | null;
  fbId: string | null; startedAt: string | null; act: string | null; page: PageRef | null; media: { id: string; name: string; kind?: string } | null; attempts: number;
  code: number | null; subcode: number | null; userTitle: string | null; userMsg: string | null; raw: string | null;
};
const ITEM_COLS = "id,level,name,status,error,error_kind,ad_account_id,parent_id,fb_id,started_at,attempts,pageId:payload->>pageId,creativeId:payload->>creativeId";
type ItemRow = Pick<BulkItem, "id" | "level" | "name" | "status" | "error" | "error_kind" | "ad_account_id" | "parent_id" | "fb_id" | "started_at" | "attempts" | "error_code" | "error_subcode" | "error_user_title" | "error_user_msg" | "error_raw"> & { pageId: string | null; creativeId: string | null };
// shortcut: a database without migration 0012 reads without the error detail; after the 1st "column does not exist" it stops trying, until the server
// restarts. Remove once every database has 0012
let without0012 = false;
export async function jobItems(jobId: string): Promise<{ ok: true; items: JobItem[] } | { ok: false; error: string }> {
  await requireMember();
  if (!z.uuid().safeParse(jobId).success) return { ok: false, error: "Lote inválido." };
  const sb = await createClient();
  const read = (cols: string) => inPages((from, to) => sb.from("bulk_items").select(cols).eq("job_id", jobId).order("seq").order("id").range(from, to).overrideTypes<ItemRow[], { merge: false }>());
  let r = await read(without0012 ? ITEM_COLS : `${ITEM_COLS},error_code,error_subcode,error_user_title,error_user_msg,error_raw`);
  if (!without0012 && ["42703", "PGRST204"].includes(r.error?.code ?? "")) {
    without0012 = true;
    r = await read(ITEM_COLS);
  }
  const { data: rows, error } = r;
  if (error) return { ok: false, error: "Não foi possível carregar os itens do lote." };
  // only the ad stores the media; ad set and campaign inherit the one from the 1st ad below them (seq: the parent comes first and the children in order)
  const parent = new Map((rows ?? []).map((r) => [r.id as string, r.parent_id as string | null]));
  const mid = new Map<string, string>();
  for (const r of rows ?? []) if (r.creativeId) for (let k: string | null | undefined = r.id; k && !mid.has(k); k = parent.get(k)) mid.set(k, r.creativeId as string);
  const ids = [...new Set((rows ?? []).map((r) => r.ad_account_id as string))];
  const pids = [...new Set((rows ?? []).map((r) => r.pageId as string | null).filter((p): p is string => !!p))];
  // an id outside the uuid format would break the whole query in Postgres
  const mids = [...new Set(mid.values())].filter((m) => z.guid().safeParse(m).success);
  const [{ data: accts }, { data: pgs }, { data: meds }] = await Promise.all([
    ids.length ? sb.from("ad_accounts").select("id,name,fb_account_id").in("id", ids) : { data: [] },
    pids.length ? sb.from("pages").select("fb_page_id,name,picture_url").in("fb_page_id", pids) : { data: [] },
    mids.length ? sb.from("media").select("id,name,kind").in("id", mids) : { data: [] },
  ]);
  const account = new Map((accts ?? []).map((a) => [a.id as string, a as { name: string; fb_account_id: string | null }]));
  const page = new Map((pgs ?? []).map((p) => [p.fb_page_id as string, p as { name: string; picture_url: string | null }]));
  const media = new Map((meds ?? []).map((m) => [m.id as string, m as { name: string; kind: string }]));
  return {
    ok: true, items: (rows ?? []).map((i) => {
      const c = account.get(i.ad_account_id), p = i.pageId ? page.get(i.pageId) : undefined, m = mid.get(i.id);
      return {
        id: i.id, level: i.level, name: i.name, status: i.status, error: i.error, errorKind: normalizeKind(i.error_kind), account: c?.name ?? "—", accountId: i.ad_account_id, parentId: i.parent_id,
        fbId: i.fb_id ?? null, startedAt: i.started_at ?? null, act: c?.fb_account_id ?? null, page: i.pageId ? { id: i.pageId, name: p?.name ?? i.pageId, picture: p?.picture_url ?? null } : null,
        media: m ? { id: m, name: media.get(m)?.name ?? m, kind: media.get(m)?.kind } : null, attempts: i.attempts ?? 0,
        code: i.error_code ?? null, subcode: i.error_subcode ?? null, userTitle: i.error_user_title ?? null, userMsg: i.error_user_msg ?? null, raw: i.error_raw ?? null,
      };
    }),
  };
}
