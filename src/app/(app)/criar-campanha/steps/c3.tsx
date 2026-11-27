"use client";
import { ChevronDown, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

// peças visuais só do passo Conjuntos (cartões internos, recolhíveis, selos, rádios 46px)
export const Box = ({ className, children }: { className?: string; children: React.ReactNode }) => <div className={cn("rounded-[10px] border border-white/10 bg-white/[0.03] p-3", className)}>{children}</div>;
export const Lbl = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-xs font-medium">{children}</span>;
// título de caixa interna com ícone azul (Localizações, Faixa Etária, Idiomas…)
export const BoxTitle = ({ icon: Icon, children }: { icon?: LucideIcon; children: React.ReactNode }) => <span className="flex items-center gap-1.5 text-[13px] font-semibold">{Icon && <Icon className="size-3.5 text-primary" />}{children}</span>;

// cabeçalho recolhível de 44px com a seta à direita (Controles, Sugestões de Público)
export function Colapso({ title, icon: Icon, info, open: o = false, className, children }: { title: React.ReactNode; icon?: LucideIcon; info?: React.ReactNode; open?: boolean; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(o);
  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex h-11 items-center gap-1.5 rounded-[10px] border border-white/10 bg-white/[0.03] px-3 text-[13px] font-semibold">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-left">{Icon && <Icon className="size-4 text-muted-foreground" />}{title}</button>
        {info}
        <button type="button" aria-label={open ? "Recolher" : "Expandir"} aria-expanded={open} onClick={() => setOpen(!open)} className="ml-auto flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"><ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} /></button>
      </div>
      {open && <div className="space-y-3">{children}</div>}
    </div>
  );
}

export const Selo = ({ tone = "green", children }: { tone?: "green" | "amber"; children: React.ReactNode }) => (
  <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold", tone === "green" ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" : "border-amber-500/40 bg-amber-500/15 text-amber-400")}>{children}</span>
);

// cartão-rádio de uma linha (46px) com bolinha
export function Pick({ on, onClick, disabled, title, badge, hint, className }: { on: boolean; onClick: () => void; disabled?: boolean; title: string; badge?: string; hint?: string; className?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} title={hint} onClick={onClick} className={cn("flex h-[46px] w-full items-center gap-2.5 rounded-[10px] border px-3 text-left text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50", on ? "border-primary bg-primary/10" : "border-white/13 bg-white/[0.02] hover:bg-white/[0.05]", className)}>
      <span aria-hidden className={cn("flex size-4 shrink-0 items-center justify-center rounded-full border", on ? "border-primary" : "border-white/30")}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
      <span className="min-w-0 flex-1 truncate">{title}</span>{badge && <Selo>{badge}</Selo>}
    </button>
  );
}

// fichas 28px; vermelhas cheias para locais e idiomas, como na referência. `className="contents"` deixa na mesma linha do botão de adicionar
export function Chips({ items, onRemove, red, className }: { items: { k: string; l: string }[]; onRemove: (k: string) => void; red?: boolean; className?: string }) {
  if (!items.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {items.map((i) => (
        <span key={i.k} className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium", red ? "border-red-500/70 bg-red-500/75 text-white" : "border-white/15 bg-white/[0.05]")}>
          {i.l}<button type="button" aria-label={`Remover ${i.l}`} onClick={() => onRemove(i.k)} className="rounded-full opacity-80 transition-opacity hover:opacity-100"><X className="size-3" /></button>
        </span>
      ))}
    </div>
  );
}

// botão pequeno "+ Adicionar …" (28px)
export const addBtn = "inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] border border-white/13 bg-white/[0.04] px-2.5 text-[12px] font-medium transition-colors hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3.5";
