import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PageTab = { id: string; label: string; count?: number };

export function PageCard({
  icon: Icon, title, subtitle, actions, tabs, tab, onTab, children, className,
}: {
  icon: LucideIcon; title: string; subtitle?: ReactNode; actions?: ReactNode;
  tabs?: PageTab[]; tab?: string; onTab?: (id: string) => void; children?: ReactNode; className?: string;
}) {
  // o título já aparece no topo da tela: aqui fica só para leitores de tela (o ícone segue na assinatura por compatibilidade)
  void Icon;
  return (
    <section className={cn("overflow-hidden rounded-2xl border border-border bg-card", className)}>
      <h1 className="sr-only">{title}</h1>
      {(subtitle || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-6 py-3">
          <p className="text-[12px] text-muted-foreground">{subtitle}</p>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {tabs && (
        <div className="px-6 pt-4">
          <div role="tablist" className="inline-flex gap-1 rounded-[10px] bg-muted p-[3px]">
            {tabs.map((t) => (
              <button
                key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => onTab?.(t.id)}
                className={cn("flex h-[29px] items-center gap-1.5 rounded-[8px] px-3 text-[14px] font-medium transition-colors", tab === t.id ? "bg-secondary text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {t.label}
                {t.count !== undefined && <span className="rounded-full bg-background/60 px-1.5 text-[11px] tabular-nums">{t.count}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {children && <div className="p-6 pt-4">{children}</div>}
    </section>
  );
}
