"use client";
import { Popover } from "@base-ui/react/popover";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { IconCalendar } from "@/components/icons/tabler";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

const MONTHS = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const p2 = (n: number) => String(n).padStart(2, "0");
// local Date -> "2026-11-28"
export const isoDay = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
// "2026-11-28" -> "28 nov 2026"
export const shortDate = (v: string) => `${v.slice(8, 10)} ${MONTHS[Number(v.slice(5, 7)) - 1].replace(".", "")} ${v.slice(0, 4)}`;

const monthOf = (v: string) => ({ y: Number(v.slice(0, 4)), m: Number(v.slice(5, 7)) - 1 });
const btn = "inline-flex size-8 items-center justify-center rounded-[8px] text-foreground transition-[color,box-shadow] hover:bg-accent/50";
const selectBox = "relative inline-flex rounded-[8px] border border-input shadow-xs has-focus:border-ring has-focus:ring-[3px] has-focus:ring-ring/50";
const selectLabel = "flex h-8 items-center gap-1 rounded-[8px] pl-2 pr-1";

// date button (fills the row next to the time) + month calendar in a popover (opens below, left-aligned, closes on pick);
// days before `min` are disabled
export function DateButton({ value, onChange, emptyText, min, today, disabled, label }: {
  value?: string; onChange: (v: string) => void; emptyText: string; min?: string; today?: string; disabled?: boolean; label: string;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthOf(value ?? min ?? today ?? "2026-01-01"));
  // like the reference: the 1st opening goes to the minimum's month (start or today), not the value's; afterwards it reopens on the last viewed month
  const seen = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const onOpenChange = (o: boolean) => { if (o && !seen.current) { setMonth(monthOf(min ?? today ?? isoDay(new Date()))); seen.current = true; } setOpen(o); };
  // arrows move focus between days (← → 1 day, ↑ ↓ 1 week, switching month if needed); Enter picks
  const onKeys = (e: React.KeyboardEvent) => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    const current = (document.activeElement as HTMLElement | null)?.dataset.v;
    if (!step || !current) return;
    e.preventDefault();
    const [y, m, d] = current.split("-").map(Number);
    const target = new Date(y, m - 1, d + step);
    setMonth({ y: target.getFullYear(), m: target.getMonth() });
    const v = isoDay(target);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-v="${v}"]`)?.focus());
  };
  const shift = (d: number) => setMonth(({ y, m }) => ({ y: y + Math.floor((m + d) / 12), m: (((m + d) % 12) + 12) % 12 }));
  const startDay = new Date(month.y, month.m, 1).getDay();
  const weeks = Math.ceil((startDay + new Date(month.y, month.m + 1, 0).getDate()) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => new Date(month.y, month.m, i - startDay + 1));
  const baseYear = today ? Number(today.slice(0, 4)) : month.y;
  const years = [...new Set([...Array.from({ length: 7 }, (_, i) => baseYear - 2 + i), month.y])].sort((a, b) => a - b);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger disabled={disabled} aria-label={label} className={cn("inline-flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-between gap-1.5 rounded-[8px] border border-input bg-input/30 px-2.5 text-left text-xs shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50", disabled && "text-muted-foreground")}>
        <span className="flex min-w-0 items-center gap-1.5 truncate"><IconCalendar className="size-3.5 shrink-0" />{value ? shortDate(value) : emptyText}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-[70]">
          <Popover.Popup className="w-[250px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-3 text-card-foreground shadow-md outline-none transition-[opacity,scale] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {/* 32px row like the reference's: the month/year boxes (34px) overflow 1px on each side */}
            <div className="flex h-8 items-center justify-between gap-1">
              <button type="button" aria-label="Mês anterior" onClick={() => shift(-1)} className={btn}><ChevronLeft className="size-4" /></button>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                {/* like the reference: the viewed month is announced to screen readers when it changes */}
                <span role="status" aria-live="polite" className="sr-only">{new Date(month.y, month.m, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }).replace(" de ", " ")}</span>
                {/* invisible native select over the label, in a bordered box (ring when the select is focused), like the reference's calendar */}
                <span className={selectBox}><span className={selectLabel}>{MONTHS[month.m]}<ChevronDown className="size-3.5 text-muted-foreground" /></span>
                  <select aria-label="Mês" value={month.m} onChange={(e) => setMonth({ ...month, m: Number(e.target.value) })} className="absolute inset-0 cursor-pointer opacity-0">{MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
                </span>
                <span className={selectBox}><span className={selectLabel}>{month.y}<ChevronDown className="size-3.5 text-muted-foreground" /></span>
                  <select aria-label="Ano" value={month.y} onChange={(e) => setMonth({ ...month, y: Number(e.target.value) })} className="absolute inset-0 cursor-pointer opacity-0">{years.map((a) => <option key={a} value={a}>{a}</option>)}</select>
                </span>
              </div>
              <button type="button" aria-label="Próximo mês" onClick={() => shift(1)} className={btn}><ChevronRight className="size-4" /></button>
            </div>
            <div className="mt-4 grid grid-cols-7 text-center text-[0.8rem] text-muted-foreground">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
            <div ref={grid} onKeyDown={onKeys} className="mt-2 grid grid-cols-7 gap-y-2">
              {days.map((d) => {
                const v = isoDay(d);
                const outside = d.getMonth() !== month.m;
                return (
                  <button key={v} type="button" data-v={v} disabled={!!min && v < min} aria-pressed={v === value} aria-label={shortDate(v)} onClick={() => { onChange(v); setOpen(false); }}
                    className={cn("mx-auto flex size-8 items-center justify-center rounded-[8px] text-sm transition-[color,box-shadow] disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-25", v === value ? "bg-primary text-primary-foreground" : v === today ? "bg-accent" : "hover:bg-accent/50", outside && v !== value && "text-muted-foreground")}>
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
