"use client";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type Day = { dia: string; campanhas: number; anuncios: number };

export function CreatedChart({ data }: { data: Day[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="dia" tick={{ fontSize: 11 }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
          <Tooltip />
          <Legend />
          <Bar dataKey="campanhas" name="Campanhas" fill="var(--color-chart-1, #6366f1)" stackId="a" />
          <Bar dataKey="anuncios" name="Anúncios" fill="var(--color-chart-2, #22c55e)" stackId="a" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
