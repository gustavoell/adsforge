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
  // the title already shows at the top of the screen: here it's only for screen readers (the icon stays in the signature for compatibility)
  void Icon;
  return (
    // on mobile the page card disappears (no border or background): the content already comes in cards and a card inside a card only wastes width
    <section className={cn("overflow-hidden border-border max-md:-mx-1 md:rounded-xl md:border md:bg-card", className)}>
      <h1 className="sr-only">{title}</h1>
      {(subtitle || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-1 pb-3 md:px-6 md:py-3">
          <p className="text-[13px] text-muted-foreground">{subtitle}</p>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {tabs && (
        <div className="overflow-x-auto px-1 pt-4 md:px-6">
          <div role="tablist" className="inline-flex gap-1 rounded-[10px] bg-muted p-[3px]">
            {tabs.map((t) => (
              <button
                key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => onTab?.(t.id)}
                className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring", tab === t.id ? "bg-popover text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {t.label}
                {t.count !== undefined && <span className="rounded-full bg-accent px-1.5 text-[11px] tabular-nums text-muted-foreground">{t.count}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {children && <div className="px-1 py-4 md:p-6 md:pt-4">{children}</div>}
    </section>
  );
}
