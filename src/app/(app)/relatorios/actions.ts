"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { toQuery, paramsSchema, firstError } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { collectReport } from "./collect";

type Res = { ok: true; url: string } | { ok: false; error: string };
// `relatorios` table not created yet (pending migration): PostgREST answers PGRST205 (or 42P01 from Postgres)
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);

export async function generateReport(input: unknown): Promise<Res> {
  const me = await requireMember();
  const r = paramsSchema(new Date()).safeParse(input);
  if (!r.success) return { ok: false, error: firstError(r.error) };
  const p = r.data;
  const sb = await createClient();
  const { data: row, error } = await sb.from("relatorios")
    .insert({ nome: p.nome, tipo: p.tipo, status: "processando", desde: p.desde, ate: p.ate, contas: p.contas, metricas: p.metricas })
    .select("id").single();
  if (error) return MISSING_TABLE_CODES.has(error.code) ? { ok: true, url: `/relatorios/ver?${toQuery(p)}` } : { ok: false, error: "Não foi possível salvar o relatório." };

  const reportData = await collectReport(p, me).catch((e) => { console.error("generateReport:", e); return "Falha ao gerar o relatório."; });
  const outcome = typeof reportData === "string" ? { status: "erro", erro: reportData } : { status: "pronto", dados: reportData };
  const { error: e2 } = await sb.from("relatorios").update(outcome).eq("id", row.id);
  if (e2) console.error("generateReport:", e2.message); // stays "processando" and turns into an error by itself after 10 min (effectiveStatus)
  await logActivity({ action: "relatorio.gerar", targetType: "relatorio", targetId: row.id, result: outcome.status === "pronto" ? "ok" : "erro", detail: { nome: p.nome } });
  revalidatePath("/relatorios");
  return { ok: true, url: `/relatorios/${row.id}` };
}

export async function deleteReport(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Relatório inválido." };
  const sb = await createClient(); // RLS: only the author or the owner can delete
  const { data, error } = await sb.from("relatorios").delete().eq("id", id).select("id,nome");
  if (error || !data?.length) return { ok: false, error: "Não foi possível excluir o relatório." };
  await logActivity({ action: "relatorio.excluir", targetType: "relatorio", targetId: id, result: "ok", detail: { nome: data[0].nome } });
  revalidatePath("/relatorios");
  return { ok: true };
}
