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
  return (
    <section className={cn("rounded-xl border border-white/8 bg-card", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4">
        <div className="flex items-center gap-3">
          <span className="bg-brand flex size-10 items-center justify-center rounded-xl text-white"><Icon className="size-5" /></span>
          <div>
            <h1 className="text-lg font-semibold leading-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {tabs && (
        <div role="tablist" className="flex gap-5 border-b border-white/8 px-5">
          {tabs.map((t) => (
            <button
              key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => onTab?.(t.id)}
              className={cn("-mb-px flex items-center gap-2 border-b-2 pb-2.5 text-sm transition-colors", tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {t.label}
              {t.count !== undefined && <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{t.count}</span>}
            </button>
          ))}
        </div>
      )}
      {children && <div className="p-5">{children}</div>}
    </section>
  );
}
