"use client";
import { Info, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { Found } from "../actions";

const ctl = "rounded-[8px] border border-white/13 bg-white/[0.04] text-[14px] outline-none transition-[color,background-color,border-color,box-shadow] duration-150 placeholder:text-muted-foreground hover:border-white/25 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50";
export const field = `h-9 px-3 ${ctl}`;
export const area = `min-h-20 w-full px-2.5 py-1.5 ${ctl}`;

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

// (i) com explicação ao passar o mouse ou focar
export function InfoTip({ text }: { text: string }) {
  return (
    <span className="group/tip relative inline-flex">
      <button type="button" aria-label={text} className="rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"><Info className="size-3.5" /></button>
      <span role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-30 mt-1.5 hidden w-64 -translate-x-1/2 rounded-lg border border-white/10 bg-popover p-2.5 text-[11px] font-normal leading-snug text-popover-foreground shadow-lg group-focus-within/tip:block group-hover/tip:block">{text}</span>
    </span>
  );
}

// cartão de seção: título com ícone, (i) opcional e ação à direita
export function Section({ title, hint, icon: Icon, info, right, children }: { title: React.ReactNode; hint?: string; icon?: LucideIcon; info?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-[14px] border border-border bg-card px-6 py-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold">{Icon && <Icon className="size-[18px] text-primary" />}{title}{info && <InfoTip text={info} />}</h2>
          {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

// botão pílula violeta (Gerar / Montar nome)
export function GerarButton({ children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn("inline-flex h-[34px] items-center gap-1.5 rounded-full border border-violet-500/70 bg-violet-500/10 px-3.5 text-[14px] font-semibold text-violet-200 shadow-[0_0_8px_rgba(139,92,246,.35)] transition-[color,background-color,box-shadow] duration-150 hover:bg-violet-500/20 hover:text-white hover:shadow-[0_0_14px_rgba(139,92,246,.6)] disabled:opacity-50 [&_svg]:size-4", className)}>{children}</button>;
}

// cartão de rádio com bolinha visível (tipo de campanha, lance, objetivo, meta de desempenho)
export function RadioCard({ on, onClick, icon: Icon, title, text, badge, disabled }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: string; text?: string; badge?: string; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={cn("flex w-full items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50", on ? "border-primary bg-primary/10" : "border-white/13 bg-white/[0.02] hover:bg-white/[0.05]")}>
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors", on ? "border-primary" : "border-white/30")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[14px] font-semibold">{Icon && <Icon className="size-3.5 text-muted-foreground" />}{title}{badge && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{badge}</span>}</span>
        {text && <span className="block text-[11px] text-muted-foreground">{text}</span>}
      </span>
    </button>
  );
}

// cartão selecionável (objetivo, CBO/ABO, posicionamentos…)
export function OptionCard({ on, onClick, icon: Icon, title, text, disabled }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: string; text?: string; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={cn("flex w-full gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-50", on ? "border-primary bg-primary/10" : "border-white/10 hover:bg-muted/40")}>
      {Icon && <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}><Icon className="size-4" /></span>}
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold">{title}</span>
        {text && <span className="block text-[11px] text-muted-foreground">{text}</span>}
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[] }) {
  return (
    <div role="radiogroup" className="inline-flex flex-wrap gap-1 rounded-xl border border-white/10 bg-muted/20 p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} title={o.hint} onClick={() => onChange(o.value)} className={cn("rounded-lg px-3 py-1 text-[14px] transition-colors", value === o.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{o.label}</button>
      ))}
    </div>
  );
}

// número opcional: campo vazio vira undefined
export const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

// busca com espera de 400 ms; mostra os resultados para escolher
export function Search({ placeholder, run, onPick }: { placeholder: string; run: (q: string) => Promise<{ ok: true; results: Found[] } | { ok: false; error: string }>; onPick: (f: Found) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Found[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (q.trim().length < 2) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await run(q);
      if (!vivo) return;
      if (r.ok) { setRes(r.results); setErr(null); } else { setRes([]); setErr(r.error); }
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, run]);
  const short = q.trim().length < 2; // resultados antigos não aparecem com busca curta
  const shown = short ? [] : res;
  return (
    <div className="space-y-1">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className={`${field} w-full`} />
      {!short && err && <p className="text-xs text-destructive">{err}</p>}
      {shown.length > 0 && (
        <ul className="max-h-48 divide-y overflow-auto rounded-lg border text-sm">
          {shown.map((f) => (
            <li key={f.key}>
              <button type="button" className="w-full px-2 py-1 text-left hover:bg-muted" onClick={() => { onPick(f); setQ(""); setRes([]); }}>
                {f.name} {f.detail && <span className="text-xs text-muted-foreground">· {f.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// rótulo pequeno em caixa alta que abre uma seção dentro do cartão
export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="mt-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-subtle-foreground first:mt-0">{children}</h3>;

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-50", on ? "border-primary bg-primary" : "border-white/15 bg-muted")}>
      <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", on ? "left-6" : "left-0.5")} />
    </button>
  );
}
