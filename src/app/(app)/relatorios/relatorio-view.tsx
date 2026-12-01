"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/app/kpi-card";
import { IconArrowLeft, IconDownload } from "@/components/icons/tabler";
import { IconPrinter } from "@/components/icons/tabler-relatorios";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatar, METRICAS, rotuloPeriodo, totaisPorMoeda, TIPOS, valor, type DadosRel, type MetricaId, type Producao, type StatusId, type TipoId } from "@/lib/relatorios";
import { cn } from "@/lib/utils";
import { SeloStatus, seloBase } from "./relatorios-view";

const cartao = "rounded-xl border bg-card p-6 text-card-foreground shadow-sm";

export function RelatorioView({ nome, tipo, status, desde, ate, metricas, dados, erro, csvHref }: {
  nome: string; tipo: TipoId; status: StatusId; desde: string; ate: string; metricas: MetricaId[];
  dados: DadosRel | null; erro?: string | null; csvHref: string | null;
}) {
  const router = useRouter();
  // geração ainda rodando: relê a cada 3 s até ficar pronta (ou virar erro)
  useEffect(() => {
    if (status !== "processando") return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [status, router]);

  const escolhidas = METRICAS.filter((m) => metricas.includes(m.id));
  const daMeta = escolhidas.filter((m) => m.origem === "meta");
  const doAdsforge = escolhidas.filter((m) => m.origem === "adsforge");
  const grupos = dados ? totaisPorMoeda(dados.contas) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link href="/relatorios" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden"><IconArrowLeft className="size-4" />Relatórios</Link>
          <h2 className="text-base font-semibold">{nome}</h2>
          <span className={cn(seloBase, TIPOS[tipo].selo)}>{TIPOS[tipo].rotulo}</span>
          <SeloStatus status={status} />
          <span className="text-sm text-muted-foreground">{rotuloPeriodo(desde, ate)}</span>
        </div>
        {status === "pronto" && (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {csvHref && <a href={csvHref} className={cn(buttonVariants({ variant: "outline" }), "h-8")}><IconDownload className="mr-2 size-4" />Download</a>}
            <Button variant="outline" className="h-8" onClick={() => window.print()}><IconPrinter className="mr-2 size-4" />Imprimir</Button>
          </div>
        )}
      </div>

      {status === "processando" && <p className="text-sm text-muted-foreground">Gerando o relatório...</p>}
      {status === "erro" && <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{erro || "A geração do relatório não terminou. Gere de novo."}</p>}

      {dados && status === "pronto" && (
        <>
          {dados.avisos.map((a) => <p key={a} className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{a}</p>)}
          {!dados.contas.length && <p className="text-sm text-muted-foreground">Sem dados da Meta para este período.</p>}

          {daMeta.length > 0 && grupos.map((g) => {
            const dias = dados.dias.find((d) => d.moeda === g.moeda)?.days ?? [];
            return (
              <section key={g.moeda} className="space-y-3">
                {grupos.length > 1 && <h3 className="text-sm font-medium">{g.moeda} <span className="font-normal text-muted-foreground">• {g.contas} {g.contas === 1 ? "conta" : "contas"}</span></h3>}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {daMeta.map((m) => <KpiCard key={m.id} label={m.rotulo} value={formatar(m.id, valor(m.id, g.totais), g.moeda)} hint={m.id === "resultados" ? "compras ou cadastros" : undefined} />)}
                </div>
                {dias.length > 0 && (
                  <div className={cartao}>
                    <p className="mb-2 text-sm text-muted-foreground">Gasto por dia ({g.moeda})</p>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dias.map((d) => ({ dia: `${d.day.slice(8)}/${d.day.slice(5, 7)}`, gasto: d.spend }))}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="dia" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
                          <YAxis tick={{ fontSize: 11 }} width={48} />
                          <Tooltip formatter={(v) => formatar("gasto", Number(v), g.moeda)} />
                          <Bar dataKey="gasto" name="Gasto" fill="var(--color-chart-1, #6366f1)" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          {dados.contas.length > 0 && (
            <div className={cartao}>
              <p className="mb-3 leading-none font-semibold">Por conta</p>
              <div className="relative w-full overflow-x-auto">
                <table className="w-full caption-bottom text-sm">
                  <thead className="[&_tr]:border-b">
                    <tr>
                      <th className="h-10 px-2 text-left font-medium whitespace-nowrap">Conta</th>
                      <th className="h-10 px-2 text-left font-medium whitespace-nowrap">Moeda</th>
                      {escolhidas.map((m) => <th key={m.id} className="h-10 px-2 text-right font-medium whitespace-nowrap">{m.rotulo}</th>)}
                    </tr>
                  </thead>
                  <tbody className="[&_tr:last-child]:border-0">
                    {dados.contas.map((c) => (
                      <tr key={c.id} className="border-b transition-colors hover:bg-muted/50">
                        <td className="p-2 font-medium">{c.nome}</td>
                        <td className="p-2 text-muted-foreground">{c.moeda}</td>
                        {escolhidas.map((m) => <td key={m.id} className="p-2 text-right tabular-nums">{formatar(m.id, valor(m.id, c), c.moeda)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className={cartao}>
            <p className="mb-3 leading-none font-semibold">No AdsForge</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label="Lotes" value={formatar("campanhas", dados.lotes, "")} />
              {doAdsforge.map((m) => <KpiCard key={m.id} label={m.rotulo} value={formatar(m.id, dados.producao[m.id as keyof Producao], "")} />)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
