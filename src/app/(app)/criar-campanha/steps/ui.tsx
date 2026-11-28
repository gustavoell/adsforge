"use client";
import { CircleHelp, type LucideIcon } from "lucide-react";
import { Dica } from "@/components/dica";
import { cn } from "@/lib/utils";

// campos no visual da referência: borda --input, fundo 6%, sem hover; foco = borda ciano (#00a6e2) + anel de 3px nos campos de uma linha e só a borda nas caixas de texto
const ctl = "rounded-[8px] border border-input bg-secondary text-[14px] outline-none transition-[color,background-color,border-color,box-shadow] duration-150 placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50";
export const field = `h-9 px-3 ${ctl} focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50`;
export const area = `min-h-16 w-full resize-none px-3 py-2 leading-5 field-sizing-content ${ctl} focus:border-ring`;

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

// (?) com a dica branca acima (seta de 10px, 150 ms); `label` dá o nome acessível quando o texto não é só string
export function InfoTip({ text, label }: { text: React.ReactNode; label?: string }) {
  return (
    <Dica text={text}>
      <button type="button" aria-label={label ?? (typeof text === "string" ? text : "Ajuda")} className="-my-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background">
        <CircleHelp className="size-3.5" />
      </button>
    </Dica>
  );
}

// cartão de seção: título 16/600 (entrelinha 24) com ícone, (?) opcional e ação à direita
export function Section({ title, hint, icon: Icon, iconClassName, info, right, className, children }: { title: React.ReactNode; hint?: string; icon?: LucideIcon; iconClassName?: string; info?: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("space-y-4 rounded-[14px] border border-border bg-card px-4 pb-4 pt-[11px]", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold leading-6">{Icon && <Icon className={cn("size-[18px] text-primary", iconClassName)} />}{title}{info && <InfoTip text={info} />}</h2>
          {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

// botão pílula roxa (Gerar): 67×24, 10px/500, brilho ciano pulsando
export function GerarButton({ children, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={cn("inline-flex h-6 min-w-[67px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-purple-500 bg-input/30 px-2.5 text-[10px] font-medium text-purple-400 outline-none transition-[color,background-color,box-shadow] duration-150 animate-[glow-pulse_2.5s_ease-in-out_infinite] hover:bg-purple-900/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:animate-none disabled:opacity-50 [&_svg]:size-3", className)}>{children}</button>;
}

// número opcional: campo vazio vira undefined
export const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

// rótulo de seção dentro do cartão (IDENTIFICAÇÃO, TIPO DE CAMPANHA…): 12px/600 maiúsculo, fonte normal
export const Eyebrow = ({ children }: { children: React.ReactNode }) => <h3 className="mt-3 flex items-center gap-1 text-[12px] font-semibold uppercase leading-4 tracking-wide text-muted-foreground first:mt-0">{children}</h3>;

// chave 32×18 com bolinha de 16px (verde no Advantage+ público, como na referência)
export function Switch({ on, onChange, label, disabled, tone, className }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; tone?: "green"; className?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent outline-none transition-colors duration-150 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50", on ? (tone === "green" ? "bg-emerald-500" : "bg-primary") : "bg-input/80", className)}>
      <span className={cn("block size-4 rounded-full bg-white transition-transform duration-150", on ? "translate-x-[14px]" : "translate-x-0")} />
    </button>
  );
}
