"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { selectClass } from "@/components/app/filter-bar";
import { Select } from "@/components/app/select";

export type Day = { dia: string; campanhas: number; anuncios: number; falhas: number };
const RANGES = [7, 30, 90] as const;

// recebe 90 dias e mostra os últimos 7 / 30 / 90; o cartão inteiro vive aqui porque o período é estado do cliente
export function CreatedChart({ data }: { data: Day[] }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const shown = data.slice(-days);
  const sum = (k: "campanhas" | "anuncios" | "falhas") => shown.reduce((s, d) => s + d[k], 0);
  const total = sum("campanhas");
  const vazio = shown.every((d) => d.campanhas === 0 && d.anuncios === 0 && d.falhas === 0);
  const legenda = [["#1877f2", "Campanhas", total], ["#22c55e", "Itens com sucesso", sum("anuncios")], ["#ef4444", "Itens com falha", sum("falhas")]] as const;
  return (
    <section className="flex min-h-[458px] flex-col rounded-[14px] border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Campanhas criadas</h2>
          <p className="text-xs text-subtle-foreground">{total} {total === 1 ? "campanha" : "campanhas"}</p>
        </div>
        <Select aria-label="Período do gráfico" value={days} onChange={(e) => setDays(Number(e.target.value) as (typeof RANGES)[number])} className={`${selectClass} h-8 w-40`}>
          {RANGES.map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
        </Select>
      </div>
      {vazio ? (
        <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Nenhuma campanha criada no período</div>
      ) : (
        <div className="mt-4 h-72 w-full flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={shown}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="dia" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} tickLine={false} axisLine={false} />
              <Tooltip />
              <Bar dataKey="campanhas" name="Campanhas" fill="#1877f2" />
              <Bar dataKey="anuncios" name="Itens com sucesso" fill="#22c55e" />
              <Bar dataKey="falhas" name="Itens com falha" fill="#ef4444" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-3 text-xs text-muted-foreground">
        {legenda.map(([cor, nome, n]) => (
          <span key={nome} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: cor }} />{nome}: {n}</span>
        ))}
      </div>
    </section>
  );
}
