import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { requireMember } from "@/lib/auth/require-member";
import { effectiveStatus, type ReportData, type MetricId, type ReportStatusId, type ReportTypeId } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { ReportView } from "../report-view";

export const metadata: Metadata = { title: "Relatório" };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  await requireMember();
  if (!z.uuid().safeParse(id).success) notFound();
  const sb = await createClient(); // RLS: author or owner
  const { data: r } = await sb.from("relatorios").select("nome,tipo,status,desde,ate,metricas,dados,erro,created_at").eq("id", id).maybeSingle();
  if (!r) notFound();
  const status = effectiveStatus(r.status as ReportStatusId, r.created_at as string, new Date());
  return (
    <ReportView
      name={r.nome} type={r.tipo as ReportTypeId} status={status} since={r.desde} until={r.ate} metrics={r.metricas as MetricId[]}
      data={r.dados as ReportData | null} error={r.erro} csvHref={`/relatorios/${id}/csv`}
    />
  );
}
