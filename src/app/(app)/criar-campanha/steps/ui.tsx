"use client";
import { Info, Wand2, type LucideIcon } from "lucide-react";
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
      <span role="tooltip" className="pointer-events-none absolute left-1/2 top-full z-30 mt-1.5 hidden w-64 -translate-x-1/2 rounded-lg border border-white/10 bg-popover p-2.5 text-[11px] font-normal normal-case leading-snug text-popover-foreground shadow-lg group-focus-within/tip:block group-hover/tip:block">{text}</span>
    </span>
  );
}

// cartão de seção: título com ícone, (i) opcional e ação à direita (padding 16, título 16/600 sem entrelinha, como na referência)
export function Section({ title, hint, icon: Icon, info, right, children }: { title: React.ReactNode; hint?: string; icon?: LucideIcon; info?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-[14px] border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold leading-none">{Icon && <Icon className="size-[18px] text-primary" />}{title}{info && <InfoTip text={info} />}</h2>
          {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

// botão pílula violeta (Gerar / Montar nome): 67×24, 10px/500
export function GerarButton({ children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn("inline-flex h-6 min-w-[67px] shrink-0 items-center justify-center gap-1 rounded-full border border-violet-500/70 bg-violet-500/10 px-3 text-[10px] font-medium text-violet-200 shadow-[0_0_8px_rgba(139,92,246,.35)] transition-[color,background-color,box-shadow] duration-150 hover:bg-violet-500/20 hover:text-white hover:shadow-[0_0_14px_rgba(139,92,246,.6)] disabled:opacity-50 [&_svg]:size-3", className)}>{children}</button>;
}

// "Gerar" DENTRO do campo: o pai precisa de `relative` e o campo de `pr-20` para o texto não passar por baixo
export function InlineGerar({ className, children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <GerarButton {...p} className={cn("absolute right-1.5 top-1/2 -translate-y-1/2", className)}>{children ?? <><Wand2 /> Gerar</>}</GerarButton>;
}

// cartão de rádio com bolinha de 16px no canto (tipo de campanha, lance, objetivo, meta de desempenho); escolhido = borda azul + fundo azul 10%
export function RadioCard({ on, onClick, icon: Icon, title, text, badge, disabled }: { on: boolean; onClick: () => void; icon?: LucideIcon; title: string; text?: string; badge?: string; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={cn("flex w-full items-start gap-2.5 rounded-[10px] border p-3 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50", on ? "border-primary bg-primary/10" : "border-white/13 bg-white/[0.02] hover:bg-white/[0.05]")}>
      <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors", on ? "border-primary" : "border-input bg-secondary")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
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

// número opcional: campo vazio vira undefined
export const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

// busca com espera de 400 ms; resultados numa lista flutuante logo abaixo do campo
export function Search({ placeholder, run, onPick, className, inputClassName }: { placeholder: string; run: (q: string) => Promise<{ ok: true; results: Found[] } | { ok: false; error: string }>; onPick: (f: Found) => void; className?: string; inputClassName?: string }) {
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
    <div className={cn("relative", className)}>
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")} placeholder={placeholder} aria-label={placeholder.replace(/^\+\s*/, "")} className={cn(field, "w-full", inputClassName)} />
      {!short && err && <p className="mt-1 text-xs text-destructive">{err}</p>}
      {shown.length > 0 && (
        <ul className="absolute left-0 top-full z-30 mt-1 max-h-56 w-full min-w-64 divide-y divide-white/8 overflow-auto rounded-lg border border-border bg-popover text-sm shadow-lg">
          {shown.map((f) => (
            <li key={f.key}>
              <button type="button" className="w-full px-2.5 py-1.5 text-left transition-colors hover:bg-accent" onClick={() => { onPick(f); setQ(""); setRes([]); }}>
                {f.name} {f.detail && <span className="text-xs text-muted-foreground">· {f.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// rótulo de seção dentro do cartão (IDENTIFICAÇÃO, TIPO DE CAMPANHA…): 12px/600 maiúsculo, fonte normal
export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="mt-3 flex items-center gap-1.5 text-[12px] font-semibold uppercase text-muted-foreground first:mt-0">{children}</h3>;

// chave 32×18 com bolinha de 14px (verde no Advantage+ público, como na referência)
export function Switch({ on, onChange, label, disabled, tone }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; tone?: "green" }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("relative h-[18px] w-8 shrink-0 rounded-full border transition-colors disabled:opacity-50", on ? (tone === "green" ? "border-emerald-500 bg-emerald-500" : "border-primary bg-primary") : "border-white/15 bg-muted")}>
      <span className={cn("absolute top-px size-3.5 rounded-full bg-white transition-all", on ? "left-[15px]" : "left-px")} />
    </button>
  );
}
