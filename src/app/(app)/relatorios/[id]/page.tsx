import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { statusEfetivo, type DadosRel, type MetricaId, type StatusId, type TipoId } from "@/lib/relatorios";
import { createClient } from "@/lib/supabase/server";
import { RelatorioView } from "../relatorio-view";

export const metadata: Metadata = { title: "Relatório" };

export default async function RelatorioPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  await requireMember();
  if (!z.uuid().safeParse(id).success) notFound();
  const sb = await createClient(); // RLS: autor ou dono
  const { data: r } = await sb.from("relatorios").select("nome,tipo,status,desde,ate,metricas,dados,erro,created_at").eq("id", id).maybeSingle();
  if (!r) notFound();
  const status = statusEfetivo(r.status as StatusId, r.created_at as string, new Date());
  return (
    <RelatorioView
      nome={r.nome} tipo={r.tipo as TipoId} status={status} desde={r.desde} ate={r.ate} metricas={r.metricas as MetricaId[]}
      dados={r.dados as DadosRel | null} erro={r.erro} csvHref={`/relatorios/${id}/csv`}
    />
  );
}
