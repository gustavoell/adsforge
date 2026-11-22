"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

export type Day = { dia: string; campanhas: number; anuncios: number };
const RANGES = [7, 30, 90] as const;

// recebe 90 dias e mostra os últimos 7 / 30 / 90
export function CreatedChart({ data }: { data: Day[] }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Período do gráfico" className="inline-flex rounded-lg border border-white/10 p-0.5 text-sm">
        {RANGES.map((d) => (
          <button
            key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}
            className={cn("rounded-md px-3 py-1 transition-colors", days === d ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >{d} dias</button>
        ))}
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.slice(-days)}>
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
    </div>
  );
}
