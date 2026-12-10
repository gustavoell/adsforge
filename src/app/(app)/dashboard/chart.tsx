"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select } from "@/components/app/select";

export type Day = { iso: string; campanhas: number; anuncios: number; falhas: number };
type Period = 90 | 30 | 7;
const RANGES: Period[] = [90, 30, 7];
const STORAGE_KEY = "adsforge:dashboard:periodo";
// chart series via the --chart-1/--chart-2 tokens (checked with validate_palette in both themes)
const COLORS = { campanhas: "var(--chart-1)", anuncios: "var(--chart-2)" } as const;
const formatDate = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", o);

// bar tooltip in the reference style: short date, color square, name and value
function BarTooltip({ active, payload, label }: { active?: boolean; payload?: readonly { dataKey?: unknown; name?: unknown; value?: unknown }[]; label?: unknown }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="grid min-w-[8rem] items-start gap-1.5 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium">{formatDate(String(label), { weekday: "short", day: "numeric", month: "short" })}</div>
      <div className="grid gap-1.5">
        {payload.map((p) => (
          <div key={String(p.dataKey)} className="flex w-full items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: COLORS[p.dataKey as keyof typeof COLORS] }} />
            <div className="flex flex-1 items-center justify-between gap-2 leading-none">
              <span className="text-muted-foreground">{String(p.name)}</span>
              <span className="font-mono font-medium tabular-nums text-foreground">{Number(p.value).toLocaleString("pt-BR")}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// receives 90 days and shows the last 90 / 30 / 7; the whole card lives here because the period is client state
export function CreatedChart({ data: series }: { data: Day[] }) {
  const [days, setDays] = useState<Period>(30);
  const groupRef = useRef<HTMLDivElement>(null);
  // as in the reference: remembers the chosen period; with no preference, 7 days on mobile
  useEffect(() => {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    setDays(RANGES.includes(saved as Period) ? (saved as Period) : matchMedia("(max-width: 767px)").matches ? 7 : 30);
  }, []);
  const choose = (d: Period) => { setDays(d); localStorage.setItem(STORAGE_KEY, String(d)); };
  // arrow keys only move focus between the options (Space/Enter selects), like the reference ToggleGroup
  const onArrowKey = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    groupRef.current?.querySelectorAll("button")[(i + step + RANGES.length) % RANGES.length]?.focus();
  };

  const shown = series.slice(-days);
  const sum = (k: "campanhas" | "anuncios" | "falhas") => shown.reduce((s, d) => s + d[k], 0);
  const total = sum("campanhas");
  // as in the reference: with no campaign in the period, show the empty state even if there are items or failures
  const empty = total === 0;
  const legend = [["bg-chart-1", "Campanhas", total], ["bg-chart-2", "Itens com Sucesso", sum("anuncios")], ["bg-destructive", "Itens com Falha", sum("falhas")]] as const;
  return (
    <section className="@container/card flex h-full w-full flex-col gap-4 rounded-xl border border-border bg-card py-5">
      <div className="grid grid-cols-[1fr_auto] items-start gap-1 px-4 md:px-6">
        <h2 className="text-base leading-6 font-semibold">Campanhas Criadas</h2>
        <p className="text-[13px] text-muted-foreground">{total} campanhas</p>
        <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
          <div ref={groupRef} role="group" className="hidden @[767px]/card:flex">
            {RANGES.map((d, i) => (
              <button
                key={d} type="button" role="radio" aria-checked={days === d} tabIndex={days === d ? 0 : -1}
                onClick={() => choose(d)} onKeyDown={(e) => onArrowKey(e, i)}
                className="h-9 border border-input px-4 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] not-first:border-l-0 first:rounded-l-[8px] last:rounded-r-[8px] hover:bg-accent focus-visible:z-10 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-checked:bg-accent"
              >
                Últimos {d} dias
              </button>
            ))}
          </div>
          <div className="@[767px]/card:hidden">
            <Select aria-label="Selecionar intervalo de tempo" value={days} onChange={(e) => choose(Number(e.target.value) as Period)} className="h-8 w-40 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30" popupClassName="rounded-xl" itemClassName="rounded-lg">
              {RANGES.map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
            </Select>
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col px-2 sm:px-6">
        {empty ? (
          <div className="flex h-[220px] flex-col items-center justify-center text-muted-foreground md:h-[280px] 2xl:h-[340px]"><p>Nenhuma campanha criada no período</p></div>
        ) : (
          <>
            <div className="h-[220px] w-full md:h-[280px] 2xl:h-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shown} barGap={2}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.5} />
                  <XAxis dataKey="iso" tickFormatter={(iso: string) => formatDate(iso, { day: "numeric", month: "short" })} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} />
                  <YAxis width={40} tickMargin={8} allowDecimals={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: "var(--primary)", opacity: 0.1 }} content={<BarTooltip />} />
                  <Bar dataKey="campanhas" name="Campanhas" fill={COLORS.campanhas} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="anuncios" name="Itens com Sucesso" fill={COLORS.anuncios} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[13px]">
              {legend.filter(([, name, n]) => name !== "Itens com Falha" || n > 0).map(([color, name, n]) => (
                <div key={name} className="flex items-center gap-2">
                  <span className={`size-3 rounded-sm ${color}`} />
                  <span className="text-muted-foreground">{name}:</span>
                  <span className="font-medium">{n.toLocaleString("pt-BR")}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
