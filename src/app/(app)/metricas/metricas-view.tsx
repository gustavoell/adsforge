"use client";
import { BarChart3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { KpiCard } from "@/components/app/kpi-card";
import { MultiSelect, type Option } from "@/components/app/multi-select";
import { PageCard } from "@/components/app/page-card";
import { Button } from "@/components/ui/button";
import type { Bloco } from "@/lib/metricas";
import { PERIODS, type Period } from "@/lib/meta/manage";
import { Select } from "@/components/app/select";

const int = (v: number) => new Intl.NumberFormat("pt-BR").format(v);
const money = (v: number | null, cur: string) => { if (v == null) return "—"; try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v); } catch { return `${v.toFixed(2)} ${cur}`; } };
const pct = (v: number | null) => (v == null ? "—" : `${v.toFixed(2).replace(".", ",")}%`);

export function MetricasView({ contas, selecionadas, periodo, blocos, errors, limitado }: {
  contas: Option[]; selecionadas: string[]; periodo: Period; blocos: Bloco[]; errors: string[]; limitado: boolean;
}) {
  const router = useRouter();
  const [sel, setSel] = useState(selecionadas);
  const [per, setPer] = useState<string>(periodo);
  const aplicar = () => router.push(`/metricas?${new URLSearchParams({ periodo: per, ...(sel.length ? { contas: sel.join(",") } : {}) })}`);

  return (
    <div className="space-y-4">
      <PageCard
        icon={BarChart3} title="Métricas" subtitle={selecionadas.length ? `${selecionadas.length} ${selecionadas.length === 1 ? "conta" : "contas"} • ${PERIODS[periodo].label.toLowerCase()}` : "Resultado somado das contas escolhidas"}
        actions={
          <>
            <MultiSelect label="Contas" emptyLabel="Escolher contas" options={contas} value={sel} onChange={setSel} />
            <Select aria-label="Período" className={selectClass} value={per} onChange={(e) => setPer(e.target.value)}>
              {(Object.keys(PERIODS) as Period[]).map((p) => <option key={p} value={p}>{PERIODS[p].label}</option>)}
            </Select>
            <Button onClick={aplicar}>Aplicar</Button>
          </>
        }
      >
        <div className="space-y-6">
          {limitado && <p className="text-sm text-muted-foreground">Mostrando só as primeiras 15 contas escolhidas.</p>}
          {errors.map((e) => <p key={e} className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{e}</p>)}
          {!selecionadas.length ? (
            <EmptyState icon={BarChart3} title="Escolha ao menos uma conta" text="Selecione as contas e o período para ver gasto, cliques e resultados somados." />
          ) : !blocos.length ? (
            <p className="text-sm text-muted-foreground">Sem dados para este período.</p>
          ) : blocos.map((b) => (
            <section key={b.currency} className="space-y-3">
              {blocos.length > 1 && <h2 className="text-sm font-medium">{b.currency} <span className="font-normal text-muted-foreground">• {b.contas} {b.contas === 1 ? "conta" : "contas"}</span></h2>}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard label="Gasto" value={money(b.spend, b.currency)} />
                <KpiCard label="Impressões" value={int(b.impressions)} />
                <KpiCard label="Cliques" value={int(b.clicks)} />
                <KpiCard label="CTR" value={pct(b.ctr)} />
                <KpiCard label="CPC" value={money(b.cpc, b.currency)} />
                <KpiCard label="Resultados" value={b.results == null ? "—" : int(b.results)} hint="compras ou cadastros" />
                <KpiCard label="Custo por resultado" value={money(b.costPerResult, b.currency)} />
              </div>
              <div className="rounded-xl border border-foreground/8 p-4">
                <p className="mb-2 text-sm text-muted-foreground">Gasto por dia ({b.currency})</p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={b.days.map((d) => ({ dia: `${d.day.slice(8)}/${d.day.slice(5, 7)}`, gasto: d.spend }))}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="dia" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
                      <YAxis tick={{ fontSize: 11 }} width={48} />
                      <Tooltip formatter={(v) => money(Number(v), b.currency)} />
                      <Bar dataKey="gasto" name="Gasto" fill="var(--color-chart-1, #6366f1)" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>
          ))}
        </div>
      </PageCard>
    </div>
  );
}
