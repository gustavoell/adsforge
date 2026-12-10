"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/app/kpi-card";
import { IconArrowLeft, IconDownload } from "@/components/icons/tabler";
import { IconPrinter } from "@/components/icons/tabler-reports";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatMetric, METRICS, periodLabel, totalsByCurrency, REPORT_TYPES, metricValue, type ReportData, type MetricId, type Production, type ReportStatusId, type ReportTypeId } from "@/lib/reports";
import { cn } from "@/lib/utils";
import { StatusBadge, badgeBase } from "./reports-view";

const cardClass = "rounded-xl border bg-card p-6 text-card-foreground";

export function ReportView({ name, type, status, since, until, metrics, data, error, csvHref }: {
  name: string; type: ReportTypeId; status: ReportStatusId; since: string; until: string; metrics: MetricId[];
  data: ReportData | null; error?: string | null; csvHref: string | null;
}) {
  const router = useRouter();
  // generation still running: re-reads every 3 s until it's ready (or becomes an error)
  useEffect(() => {
    if (status !== "processando") return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [status, router]);

  const selected = METRICS.filter((m) => metrics.includes(m.id));
  const metaMetrics = selected.filter((m) => m.source === "meta");
  const adsforgeMetrics = selected.filter((m) => m.source === "adsforge");
  const groups = data ? totalsByCurrency(data.contas) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link href="/relatorios" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden"><IconArrowLeft className="size-4" />Relatórios</Link>
          <h2 className="text-base font-semibold">{name}</h2>
          <span className={cn(badgeBase, REPORT_TYPES[type].badge)}>{REPORT_TYPES[type].label}</span>
          <StatusBadge status={status} />
          <span className="text-sm text-muted-foreground">{periodLabel(since, until)}</span>
        </div>
        {status === "pronto" && (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {csvHref && <a href={csvHref} className={cn(buttonVariants({ variant: "outline" }), "h-8")}><IconDownload className="mr-2 size-4" />Download</a>}
            <Button variant="outline" className="h-8" onClick={() => window.print()}><IconPrinter className="mr-2 size-4" />Imprimir</Button>
          </div>
        )}
      </div>

      {status === "processando" && <p className="text-sm text-muted-foreground">Gerando o relatório...</p>}
      {status === "erro" && <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{error || "A geração do relatório não terminou. Gere de novo."}</p>}

      {data && status === "pronto" && (
        <>
          {data.avisos.map((a) => <p key={a} className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{a}</p>)}
          {!data.contas.length && <p className="text-sm text-muted-foreground">Sem dados da Meta para este período.</p>}

          {metaMetrics.length > 0 && groups.map((g) => {
            const days = data.dias.find((d) => d.moeda === g.currency)?.days ?? [];
            return (
              <section key={g.currency} className="space-y-3">
                {groups.length > 1 && <h3 className="text-sm font-medium">{g.currency} <span className="font-normal text-muted-foreground">• {g.contas} {g.contas === 1 ? "conta" : "contas"}</span></h3>}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {metaMetrics.map((m) => <KpiCard key={m.id} label={m.label} value={formatMetric(m.id, metricValue(m.id, g.totals), g.currency)} hint={m.id === "resultados" ? "compras ou cadastros" : undefined} />)}
                </div>
                {days.length > 0 && (
                  <div className={cardClass}>
                    <p className="mb-2 text-sm text-muted-foreground">Gasto por dia ({g.currency})</p>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={days.map((d) => ({ dia: `${d.day.slice(8)}/${d.day.slice(5, 7)}`, gasto: d.spend }))}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="dia" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
                          <YAxis tick={{ fontSize: 11 }} width={48} />
                          <Tooltip formatter={(v) => formatMetric("gasto", Number(v), g.currency)} />
                          <Bar dataKey="gasto" name="Gasto" fill="var(--color-chart-1, #6366f1)" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          {data.contas.length > 0 && (
            <div className={cardClass}>
              <p className="mb-3 leading-none font-semibold">Por conta</p>
              <div className="relative w-full overflow-x-auto">
                <table className="w-full caption-bottom text-sm">
                  <thead className="[&_tr]:border-b">
                    <tr>
                      <th className="h-10 px-2 text-left font-medium whitespace-nowrap">Conta</th>
                      <th className="h-10 px-2 text-left font-medium whitespace-nowrap">Moeda</th>
                      {selected.map((m) => <th key={m.id} className="h-10 px-2 text-right font-medium whitespace-nowrap">{m.label}</th>)}
                    </tr>
                  </thead>
                  <tbody className="[&_tr:last-child]:border-0">
                    {data.contas.map((c) => (
                      <tr key={c.id} className="border-b transition-colors hover:bg-muted/50">
                        <td className="p-2 font-medium">{c.nome}</td>
                        <td className="p-2 text-muted-foreground">{c.moeda}</td>
                        {selected.map((m) => <td key={m.id} className="p-2 text-right tabular-nums">{formatMetric(m.id, metricValue(m.id, c), c.moeda)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className={cardClass}>
            <p className="mb-3 leading-none font-semibold">No AdsForge</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label="Lotes" value={formatMetric("campanhas", data.lotes, "")} />
              {adsforgeMetrics.map((m) => <KpiCard key={m.id} label={m.label} value={formatMetric(m.id, data.producao[m.id as keyof Production], "")} />)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
