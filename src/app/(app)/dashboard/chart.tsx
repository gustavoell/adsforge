"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { selectClass } from "@/components/app/filter-bar";

export type Day = { dia: string; campanhas: number; anuncios: number };
const RANGES = [7, 30, 90] as const;

// recebe 90 dias e mostra os últimos 7 / 30 / 90; o cartão inteiro vive aqui porque o período é estado do cliente
export function CreatedChart({ data }: { data: Day[] }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const shown = data.slice(-days);
  const total = shown.reduce((s, d) => s + d.campanhas, 0);
  const vazio = shown.every((d) => d.campanhas === 0 && d.anuncios === 0);
  return (
    <section className="flex min-h-[26rem] flex-col rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Campanhas criadas</h2>
          <p className="text-xs text-subtle-foreground">{total} {total === 1 ? "campanha" : "campanhas"}</p>
        </div>
        <select aria-label="Período do gráfico" value={days} onChange={(e) => setDays(Number(e.target.value) as (typeof RANGES)[number])} className={selectClass}>
          {RANGES.map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
        </select>
      </div>
      {vazio ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Nenhuma campanha criada no período</div>
      ) : (
        <div className="mt-4 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={shown}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="dia" tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
              <Tooltip />
              <Legend />
              <Bar dataKey="campanhas" name="Campanhas" fill="var(--color-chart-1, #6366f1)" stackId="a" />
              <Bar dataKey="anuncios" name="Anúncios" fill="var(--color-chart-2, #22c55e)" stackId="a" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
