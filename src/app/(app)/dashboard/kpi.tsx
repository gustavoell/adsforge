import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// KPI compacto do dashboard: ícone + rótulo em caixa alta na mesma linha, valor grande embaixo
export function Kpi({ label, icon: Icon, value, hint, highlight }: { label: string; icon: LucideIcon; value: ReactNode; hint?: ReactNode; highlight?: boolean }) {
  return (
    <div className={cn("min-h-[109px] rounded-[10px] border p-4", highlight ? "border-primary/30 bg-primary/5" : "border-border bg-card")}>
      <div className="flex items-center gap-2">
        <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", highlight ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}><Icon className="size-3.5" /></span>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
      </div>
      <div className="mt-2 text-2xl font-bold">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-subtle-foreground">{hint}</div>}
    </div>
  );
}
