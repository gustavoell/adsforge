import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { toCsv } from "@/lib/csv";
import { disposicao, linhasCsv, type DadosRel, type MetricaId } from "@/lib/relatorios";
import { createClient } from "@/lib/supabase/server";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  await requireMember();
  if (!z.uuid().safeParse(id).success) return new Response("Relatório não encontrado.", { status: 404 });
  const sb = await createClient(); // RLS: autor ou dono
  const { data: r } = await sb.from("relatorios").select("nome,status,metricas,dados").eq("id", id).maybeSingle();
  if (!r || r.status !== "pronto" || !r.dados) return new Response("Relatório não encontrado.", { status: 404 });
  return new Response(toCsv(linhasCsv(r.dados as DadosRel, r.metricas as MetricaId[])), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": disposicao(r.nome), "Cache-Control": "no-store" },
  });
}
