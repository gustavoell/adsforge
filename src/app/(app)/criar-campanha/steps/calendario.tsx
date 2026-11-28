"use client";
import { Popover } from "@base-ui/react/popover";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

const MESES = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const p2 = (n: number) => String(n).padStart(2, "0");
// Date local -> "2026-11-28"
export const isoDia = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
// "2026-11-28" -> "28 nov 2026"
export const dataCurta = (v: string) => `${v.slice(8, 10)} ${MESES[Number(v.slice(5, 7)) - 1].replace(".", "")} ${v.slice(0, 4)}`;

const mesDe = (v: string) => ({ y: Number(v.slice(0, 4)), m: Number(v.slice(5, 7)) - 1 });
const btn = "inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

// botão de data 193×36 + calendário do mês num popover (abre embaixo, alinhado à esquerda, fecha ao escolher); dias antes de `min` ficam desabilitados
export function DataBotao({ value, onChange, vazio, min, hoje, disabled, label }: {
  value?: string; onChange: (v: string) => void; vazio: string; min?: string; hoje?: string; disabled?: boolean; label: string;
}) {
  const [open, setOpen] = useState(false);
  const [mes, setMes] = useState(() => mesDe(value ?? min ?? hoje ?? "2026-01-01"));
  // como na referência: a 1ª abertura vai ao mês do valor (ou atual); depois reabre no último mês visto
  const visto = useRef(false);
  const grade = useRef<HTMLDivElement>(null);
  const abrir = (o: boolean) => { if (o && !visto.current) { setMes(mesDe(value ?? min ?? hoje ?? isoDia(new Date()))); visto.current = true; } setOpen(o); };
  // setas movem o foco entre os dias (← → 1 dia, ↑ ↓ 1 semana, trocando de mês se precisar); Enter escolhe
  const teclas = (e: React.KeyboardEvent) => {
    const passo = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    const atual = (document.activeElement as HTMLElement | null)?.dataset.v;
    if (!passo || !atual) return;
    e.preventDefault();
    const [y, m, d] = atual.split("-").map(Number);
    const alvo = new Date(y, m - 1, d + passo);
    setMes({ y: alvo.getFullYear(), m: alvo.getMonth() });
    const v = isoDia(alvo);
    requestAnimationFrame(() => grade.current?.querySelector<HTMLElement>(`[data-v="${v}"]`)?.focus());
  };
  const anda = (d: number) => setMes(({ y, m }) => ({ y: y + Math.floor((m + d) / 12), m: (((m + d) % 12) + 12) % 12 }));
  const ini = new Date(mes.y, mes.m, 1).getDay();
  const semanas = Math.ceil((ini + new Date(mes.y, mes.m + 1, 0).getDate()) / 7);
  const dias = Array.from({ length: semanas * 7 }, (_, i) => new Date(mes.y, mes.m, i - ini + 1));
  const ano0 = hoje ? Number(hoje.slice(0, 4)) : mes.y;
  const anos = [...new Set([...Array.from({ length: 7 }, (_, i) => ano0 - 2 + i), mes.y])].sort((a, b) => a - b);
  return (
    <Popover.Root open={open} onOpenChange={abrir}>
      <Popover.Trigger disabled={disabled} aria-label={label} className="inline-flex h-9 w-[193px] min-w-0 cursor-pointer items-center gap-2 rounded-[8px] border border-input bg-input/30 px-3 text-left text-xs outline-none transition-colors hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed data-[popup-open]:border-ring">
        <Calendar className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{value ? dataCurta(value) : vazio}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-[70]">
          <Popover.Popup className="w-[250px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-3 text-card-foreground shadow-md outline-none transition-[opacity,scale] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-center justify-between gap-1">
              <button type="button" aria-label="Mês anterior" onClick={() => anda(-1)} className={btn}><ChevronLeft className="size-4" /></button>
              <div className="flex items-center gap-1 text-sm font-medium">
                {/* select nativo invisível sobre o rótulo, como o calendário da referência */}
                <span className="relative inline-flex h-8 items-center gap-1 rounded-[8px] px-1.5 hover:bg-accent">{MESES[mes.m]}<ChevronDown className="size-3.5 opacity-60" />
                  <select aria-label="Mês" value={mes.m} onChange={(e) => setMes({ ...mes, m: Number(e.target.value) })} className="absolute inset-0 cursor-pointer opacity-0">{MESES.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
                </span>
                <span className="relative inline-flex h-8 items-center gap-1 rounded-[8px] px-1.5 hover:bg-accent">{mes.y}<ChevronDown className="size-3.5 opacity-60" />
                  <select aria-label="Ano" value={mes.y} onChange={(e) => setMes({ ...mes, y: Number(e.target.value) })} className="absolute inset-0 cursor-pointer opacity-0">{anos.map((a) => <option key={a} value={a}>{a}</option>)}</select>
                </span>
              </div>
              <button type="button" aria-label="Próximo mês" onClick={() => anda(1)} className={btn}><ChevronRight className="size-4" /></button>
            </div>
            <div className="mt-2 grid grid-cols-7 text-center text-[0.8rem] text-muted-foreground">{SEMANA.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
            <div ref={grade} onKeyDown={teclas} className="grid grid-cols-7 gap-y-0.5">
              {dias.map((d) => {
                const v = isoDia(d);
                const fora = d.getMonth() !== mes.m;
                return (
                  <button key={v} type="button" data-v={v} disabled={!!min && v < min} aria-pressed={v === value} aria-label={dataCurta(v)} onClick={() => { onChange(v); setOpen(false); }}
                    className={cn("mx-auto flex size-8 items-center justify-center rounded-[8px] text-sm transition-colors disabled:pointer-events-none disabled:opacity-50", v === value ? "bg-primary text-primary-foreground" : v === hoje ? "bg-accent" : "hover:bg-accent/50", fora && v !== value && "text-muted-foreground")}>
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
