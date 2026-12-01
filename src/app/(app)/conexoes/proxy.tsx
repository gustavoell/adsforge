"use client";
import { IconBrowser, IconRouter, IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { cn } from "@/lib/utils";

// O AdsForge não usa proxy: as chamadas à Meta saem da internet de onde ele roda.
// As opções de proxy da referência aparecem só no visual: "Sem proxy" marcado e as outras indisponíveis.
export const INDISPONIVEL = "Indisponível no AdsForge";

const OPCOES = [
  { title: "Proxy AdsForge", text: "Para quem gerencia mais de um perfil do Facebook e sobe campanhas. O AdsForge cuida do proxy automaticamente.", icon: IconShieldCheck, on: false },
  { title: "Sem proxy", text: "Para quem usa apenas perfis conectados ao próprio navegador.", icon: IconBrowser, on: true },
  { title: "Proxy personalizado", text: "Para quem já tem provedor de proxy próprio.", icon: IconRouter, on: false },
];

// os 3 cartões das janelas Adicionar Perfil e Editar Perfil (classes medidas na referência)
export function ProxyCards({ label }: { label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {OPCOES.map((o) => (
        <div
          key={o.title} role="radio" aria-checked={o.on} aria-disabled={!o.on || undefined} title={o.on ? undefined : INDISPONIVEL}
          className={cn(
            "relative flex flex-col gap-6 rounded-xl border-2 p-4 text-card-foreground transition-all select-none",
            o.on ? "border-slate-500 bg-slate-100 opacity-100 shadow-md ring-2 ring-slate-400/50 dark:border-slate-400 dark:bg-slate-800/60" : "cursor-not-allowed border-muted bg-transparent opacity-70 shadow-sm",
          )}
        >
          <div className="flex flex-col gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-full transition-colors", o.on ? "bg-slate-600 text-white dark:bg-slate-500" : "bg-muted text-muted-foreground")}><o.icon className="size-5" /></div>
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <h4 className={cn("text-sm", o.on ? "font-semibold text-slate-900 dark:text-slate-100" : "font-medium text-muted-foreground")}>{o.title}</h4>
                {!o.on && <span className="inline-flex items-center rounded border border-muted-foreground/15 bg-muted px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-muted-foreground/70 uppercase">Indisponível</span>}
              </div>
            </div>
            <p className={cn("text-xs leading-relaxed", o.on ? "text-slate-700 dark:text-slate-300" : "text-muted-foreground/70")}>{o.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
