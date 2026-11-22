"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { isStuckPublishing, RETRY_RESET } from "@/lib/bulk/queue";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type R = { ok: true } | { ok: false; error: string };
type Ctx = { me: Awaited<ReturnType<typeof requireMember>>; sb: Awaited<ReturnType<typeof createClient>>; job: { id: string; status: string; publishing_at: string | null } };

// só criador ou dono mexem no lote (o RLS reconfere); visualizador nunca
async function ownJob(jobId: string): Promise<Ctx | string> {
  const me = await requireMember();
  if (me.role === "visualizador") return "Você não tem permissão para esta ação.";
  if (!z.uuid().safeParse(jobId).success) return "Lote inválido.";
  const sb = await createClient();
  const { data: job } = await sb.from("bulk_jobs").select("id,status,created_by,publishing_at").eq("id", jobId).maybeSingle();
  if (!job) return "Lote não encontrado.";
  if (me.role !== "dono" && job.created_by !== me.userId) return "Só quem criou o lote (ou o dono) pode fazer isso.";
  return { me, sb, job: job as Ctx["job"] };
}

async function run(action: string, jobId: string, body: (c: Ctx) => Promise<string | null>): Promise<R> {
  const c = await ownJob(jobId);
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
    const { data, error } = await sb.from("bulk_jobs").update({ status: "canceled" }).eq("id", jobId).in("status", ["queued", "running"]).select("id");
    if (error || !data?.length) return "Só dá para cancelar lotes na fila ou em andamento.";
    const { error: e2 } = await admin().from("bulk_items").update({ status: "canceled" }).eq("job_id", jobId).eq("status", "pending");
    return e2 ? "Lote cancelado, mas alguns itens pendentes não foram marcados." : null;
  });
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
