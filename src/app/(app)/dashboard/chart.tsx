"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select } from "@/components/app/select";

export type Day = { iso: string; campanhas: number; anuncios: number; falhas: number };
type Periodo = 90 | 30 | 7;
const RANGES: Periodo[] = [90, 30, 7];
const CHAVE = "adsforge:dashboard:periodo";
const COR = { campanhas: "#1877f2", anuncios: "hsl(142 76% 36%)" } as const;
const data = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", o);

// dica das barras no visual da referência: data curta, quadradinho da cor, nome e valor
function Dica({ active, payload, label }: { active?: boolean; payload?: readonly { dataKey?: unknown; name?: unknown; value?: unknown }[]; label?: unknown }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="grid min-w-[8rem] items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium">{data(String(label), { weekday: "short", day: "numeric", month: "short" })}</div>
      <div className="grid gap-1.5">
        {payload.map((p) => (
          <div key={String(p.dataKey)} className="flex w-full items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: COR[p.dataKey as keyof typeof COR] }} />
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

// recebe 90 dias e mostra os últimos 90 / 30 / 7; o cartão inteiro vive aqui porque o período é estado do cliente
export function CreatedChart({ data: dias }: { data: Day[] }) {
  const [days, setDays] = useState<Periodo>(30);
  const grupo = useRef<HTMLDivElement>(null);
  // como na referência: lembra o período escolhido; sem preferência, 7 dias no celular
  useEffect(() => {
    const salvo = Number(localStorage.getItem(CHAVE));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    setDays(RANGES.includes(salvo as Periodo) ? (salvo as Periodo) : matchMedia("(max-width: 767px)").matches ? 7 : 30);
  }, []);
  const escolher = (d: Periodo) => { setDays(d); localStorage.setItem(CHAVE, String(d)); };
  // setas só movem o foco entre as opções (Espaço/Enter escolhe), como o ToggleGroup da referência
  const seta = (e: KeyboardEvent, i: number) => {
    const passo = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    grupo.current?.querySelectorAll("button")[(i + passo + RANGES.length) % RANGES.length]?.focus();
  };

  const shown = dias.slice(-days);
  const sum = (k: "campanhas" | "anuncios" | "falhas") => shown.reduce((s, d) => s + d[k], 0);
  const total = sum("campanhas");
  // como na referência: sem campanha no período, mostra o vazio mesmo havendo itens ou falhas
  const vazio = total === 0;
  const legenda = [["bg-primary", "Campanhas", total], ["bg-emerald-500", "Itens com Sucesso", sum("anuncios")], ["bg-destructive", "Itens com Falha", sum("falhas")]] as const;
  return (
    <section className="@container/card flex h-full w-full flex-col gap-6 rounded-[14px] border border-border bg-card py-6 shadow-sm">
      <div className="grid grid-cols-[1fr_auto] items-start gap-1.5 px-6">
        <h2 className="leading-none font-semibold">Campanhas Criadas</h2>
        <p className="text-sm text-muted-foreground">{total} campanhas</p>
        <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
          <div ref={grupo} role="group" className="hidden @[767px]/card:flex">
            {RANGES.map((d, i) => (
              <button
                key={d} type="button" role="radio" aria-checked={days === d} tabIndex={days === d ? 0 : -1}
                onClick={() => escolher(d)} onKeyDown={(e) => seta(e, i)}
                className="h-9 border border-input px-4 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] not-first:border-l-0 first:rounded-l-[8px] last:rounded-r-[8px] hover:bg-accent focus-visible:z-10 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-checked:bg-accent"
              >
                Últimos {d} dias
              </button>
            ))}
          </div>
          <div className="@[767px]/card:hidden">
            <Select aria-label="Selecionar intervalo de tempo" value={days} onChange={(e) => escolher(Number(e.target.value) as Periodo)} className="h-8 w-40 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30" popupClassName="rounded-xl" itemClassName="rounded-lg">
              {RANGES.map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
            </Select>
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col px-2 pt-4 sm:px-6 sm:pt-6">
        {vazio ? (
          <div className="flex h-[280px] flex-col items-center justify-center text-muted-foreground"><p>Nenhuma campanha criada no período</p></div>
        ) : (
          <>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shown} barGap={2}>
                  <defs>
                    {Object.entries(COR).map(([k, cor]) => (
                      <linearGradient key={k} id={`grad-${k}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={cor} stopOpacity={0.9} />
                        <stop offset="95%" stopColor={cor} stopOpacity={0.4} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.5} />
                  <XAxis dataKey="iso" tickFormatter={(iso: string) => data(iso, { day: "numeric", month: "short" })} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} />
                  <YAxis width={40} tickMargin={8} allowDecimals={false} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: "var(--primary)", opacity: 0.1 }} content={<Dica />} />
                  <Bar dataKey="campanhas" name="Campanhas" fill="url(#grad-campanhas)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="anuncios" name="Itens com Sucesso" fill="url(#grad-anuncios)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
              {legenda.filter(([, nome, n]) => nome !== "Itens com Falha" || n > 0).map(([cor, nome, n]) => (
                <div key={nome} className="flex items-center gap-2">
                  <span className={`size-3 rounded-sm ${cor}`} />
                  <span className="text-muted-foreground">{nome}:</span>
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
