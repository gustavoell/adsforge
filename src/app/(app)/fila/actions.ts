"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { canTrash, jobActionAllowed, TRASHABLE, isStuckPublishing, RETRY_RESET } from "@/lib/bulk/queue";
import type { ExportItem } from "@/lib/fila";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
type Ctx = { me: Awaited<ReturnType<typeof requireMember>>; sb: Awaited<ReturnType<typeof createClient>>; job: { id: string; status: string; publishing_at: string | null; deleted_at: string | null } };

// só criador ou dono mexem no lote (o RLS reconfere); visualizador nunca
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
    // service role: só itens com falha deste lote, em contas em que quem pede pode agir
    const { data: falhos, error: e0 } = await admin().from("bulk_items").select("id,ad_account_id").eq("job_id", jobId).eq("status", "failed");
    if (e0) return "Não foi possível reenfileirar os itens.";
    const ids = (falhos ?? []).filter((i) => canAct(me.role, i.ad_account_id, me.allowedAccountIds)).map((i) => i.id);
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
    // lote primeiro: o worker ignora lote cancelado; itens em andamento terminam sozinhos
    const { data, error } = await sb.from("bulk_jobs").update({ status: "canceled" }).eq("id", jobId).in("status", ["queued", "running"]).is("deleted_at", null).select("id");
    if (error || !data?.length) return "Só dá para cancelar lotes na fila ou em andamento.";
    const { error: e2 } = await admin().from("bulk_items").update({ status: "canceled" }).eq("job_id", jobId).eq("status", "pending");
    return e2 ? "Lote cancelado, mas alguns itens pendentes não foram marcados." : null;
  });
}

// lixeira: lote parado, criador ou dono (o RLS reconfere); restaurar limpa deleted_at
export async function moverParaLixeira(jobId: string): Promise<R> {
  return run("lote.lixeira", jobId, async ({ sb, job }) => {
    if (!canTrash(job.status)) return "Só dá para mover para a lixeira lotes que não estão na fila nem em andamento.";
    const { data, error } = await sb.from("bulk_jobs").update({ deleted_at: new Date().toISOString() }).eq("id", jobId).in("status", [...TRASHABLE]).is("deleted_at", null).select("id");
    return error || !data?.length ? "Não foi possível mover o lote para a lixeira." : null;
  });
}

export async function restaurarLote(jobId: string): Promise<R> {
  return run("lote.restaurar", jobId, async ({ sb, job }) => {
    if (!job.deleted_at || !canTrash(job.status)) return "Este lote não pode ser restaurado.";
    const { data, error } = await sb.from("bulk_jobs").update({ deleted_at: null }).eq("id", jobId).in("status", [...TRASHABLE]).not("deleted_at", "is", null).select("id");
    return error || !data?.length ? "Não foi possível restaurar o lote." : null;
  }, true);
}

export async function backToDraft(jobId: string): Promise<R> {
  return run("lote.voltar_rascunho", jobId, async ({ sb, job }) => {
    if (!isStuckPublishing(job.status, job.publishing_at)) return "O lote só pode voltar a rascunho depois de 5 minutos publicando.";
    // service role: conta que o usuário não enxerga mais também tem itens a apagar
    const { error } = await admin().from("bulk_items").delete().eq("job_id", jobId);
    if (error) return "Não foi possível apagar os itens do lote; ele continua em \"publicando\".";
    const { count } = await admin().from("bulk_items").select("id", { count: "exact", head: true }).eq("job_id", jobId);
    if (count !== 0) return "Alguns itens não puderam ser apagados; ele continua em \"publicando\".";
    const { data } = await sb.from("bulk_jobs").update({ status: "draft", publishing_at: null }).eq("id", jobId).eq("status", "publishing").select("id");
    return data?.length ? null : "O lote mudou de estado; recarregue a página.";
  });
}

// novo rascunho com a configuração de um lote (qualquer status); criador ou dono, como as outras ações do lote
export async function reutilizarConfig(jobId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const c = await ownJob(jobId);
  let id: string | null = null;
  let error: string | null = typeof c === "string" ? c : null;
  if (typeof c !== "string") {
    const { data: src } = await c.sb.from("bulk_jobs").select("name,config").eq("id", jobId).maybeSingle();
    if (!src) error = "Lote não encontrado.";
    else {
      const { data, error: e } = await c.sb.from("bulk_jobs").insert({ name: `Cópia de ${src.name}`.slice(0, 120), config: src.config, status: "draft", created_by: c.me.userId }).select("id").single();
      if (e || !data) error = "Não foi possível criar o rascunho.";
      else id = data.id as string;
    }
  }
  await logActivity({ action: "lote.reutilizar", targetType: "bulk_job", targetId: id ?? jobId, result: error ? "erro" : "ok", detail: { origem: jobId } });
  return error || !id ? { ok: false, error: error ?? "Falha inesperada." } : { ok: true, id };
}

// itens dos lotes pedidos, só o que o RLS deixa o membro ver (a CSV é montada no navegador)
export async function itensParaExportar(jobIds: string[]): Promise<{ ok: true; items: ExportItem[] } | { ok: false; error: string }> {
  await requireMember();
  const ids = z.array(z.uuid()).max(200).safeParse(jobIds);
  if (!ids.success || !ids.data.length) return { ok: false, error: "Nenhum lote para exportar." };
  const sb = await createClient();
  const [{ data: jobs }, { data: accts }, { data: items, error }] = await Promise.all([
    sb.from("bulk_jobs").select("id,name").in("id", ids.data),
    sb.from("ad_accounts").select("id,name"),
    sb.from("bulk_items").select("job_id,level,name,status,error,error_kind,ad_account_id,seq").in("job_id", ids.data).order("seq").limit(20000),
  ]);
  if (error) return { ok: false, error: "Não foi possível ler os itens." };
  const job = new Map((jobs ?? []).map((j) => [j.id as string, j.name as string]));
  const acct = new Map((accts ?? []).map((a) => [a.id as string, a.name as string]));
  return { ok: true, items: (items ?? []).map((i) => ({ job: job.get(i.job_id) ?? "", level: i.level, name: i.name, account: acct.get(i.ad_account_id) ?? "", status: i.status, error: i.error, errorKind: i.error_kind })) };
}

// itens do lote para a árvore "Detalhes do processamento" (abre na hora, sem recarregar a página); o RLS limita ao que o membro vê
export type ItemLote = { id: string; level: string; name: string; status: string; error: string | null; errorKind: string | null; account: string; accountId: string; parentId: string | null };
export async function itensDoLote(jobId: string): Promise<{ ok: true; items: ItemLote[] } | { ok: false; error: string }> {
  await requireMember();
  if (!z.uuid().safeParse(jobId).success) return { ok: false, error: "Lote inválido." };
  const sb = await createClient();
  const { data: rows, error } = await sb.from("bulk_items").select("id,level,name,status,error,error_kind,ad_account_id,parent_id").eq("job_id", jobId).order("seq").limit(1000);
  if (error) return { ok: false, error: "Não foi possível carregar os itens do lote." };
  const ids = [...new Set((rows ?? []).map((r) => r.ad_account_id as string))];
  const { data: accts } = ids.length ? await sb.from("ad_accounts").select("id,name").in("id", ids) : { data: [] };
  const nome = new Map((accts ?? []).map((a) => [a.id as string, a.name as string]));
  return { ok: true, items: (rows ?? []).map((i) => ({ id: i.id, level: i.level, name: i.name, status: i.status, error: i.error, errorKind: i.error_kind, account: nome.get(i.ad_account_id) ?? "—", accountId: i.ad_account_id, parentId: i.parent_id })) };
}
