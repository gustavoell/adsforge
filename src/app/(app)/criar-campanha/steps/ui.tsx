"use client";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { Found } from "../actions";

export const field = "h-[34px] rounded-lg border bg-background px-2 text-[13px]";
export const area = "min-h-20 w-full rounded-lg border bg-background px-2 py-1 text-[13px]";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-white/8 bg-card p-4">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

// cartão selecionável (objetivo, CBO/ABO, posicionamentos…)
export function OptionCard({ on, onClick, icon: Icon, title, text, disabled }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: string; text?: string; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={cn("flex w-full gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-50", on ? "border-primary bg-primary/10" : "border-white/10 hover:bg-muted/40")}>
      {Icon && <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}><Icon className="size-4" /></span>}
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold">{title}</span>
        {text && <span className="block text-[11px] text-muted-foreground">{text}</span>}
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[] }) {
  return (
    <div role="radiogroup" className="inline-flex flex-wrap gap-1 rounded-xl border border-white/10 bg-muted/20 p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} title={o.hint} onClick={() => onChange(o.value)} className={cn("rounded-lg px-3 py-1 text-[13px] transition-colors", value === o.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{o.label}</button>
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
