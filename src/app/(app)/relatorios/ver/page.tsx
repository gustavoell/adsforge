import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { fromQuery, toQuery, paramsSchema, firstError } from "@/lib/reports";
import { collectReport } from "../collect";
import { ReportView } from "../report-view";

export const metadata: Metadata = { title: "Relatório" };

// live preview (not saved): used while the `relatorios` table doesn't exist
export default async function ViewReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const me = await requireMember();
  const r = paramsSchema(new Date()).safeParse(fromQuery(await searchParams));
  if (!r.success) return <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{firstError(r.error)}</p>;
  const p = r.data;
  const result = await collectReport(p, me);
  const failed = typeof result === "string";
  return (
    <ReportView
      name={p.nome} type={p.tipo} status={failed ? "erro" : "pronto"} since={p.desde} until={p.ate} metrics={p.metricas}
      data={failed ? null : result} error={failed ? result : null} csvHref={`/relatorios/ver/csv?${toQuery(p)}`}
    />
  );
}
