import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { toCsv } from "@/lib/csv";
import { contentDisposition, csvRows, type ReportData, type MetricId } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  await requireMember();
  if (!z.uuid().safeParse(id).success) return new Response("Relatório não encontrado.", { status: 404 });
  const sb = await createClient(); // RLS: author or owner
  const { data: r } = await sb.from("relatorios").select("nome,status,metricas,dados").eq("id", id).maybeSingle();
  if (!r || r.status !== "pronto" || !r.dados) return new Response("Relatório não encontrado.", { status: 404 });
  return new Response(toCsv(csvRows(r.dados as ReportData, r.metricas as MetricId[])), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": contentDisposition(r.nome), "Cache-Control": "no-store" },
  });
}
