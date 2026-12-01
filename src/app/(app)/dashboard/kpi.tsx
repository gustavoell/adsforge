import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconAlertTriangle } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";

// KPI compacto do dashboard como o da referência: ícone + rótulo, valor com secundário ao lado,
// e embaixo o alerta (vermelho) ou, sem alerta, a linha de tendência
export function Kpi({ label, icon: Icon, value, sub, alert, trend, highlight }: {
  label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; value: ReactNode; sub?: ReactNode; alert?: ReactNode; trend?: ReactNode; highlight?: boolean;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2 rounded-[10px] border border-border bg-card p-3 transition-all hover:shadow-sm", highlight && "border-primary/30 bg-primary/5")}>
      <div className="flex items-center gap-2">
        <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", highlight ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}><Icon className="size-4" /></div>
        <p className="text-[10px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">{label}</p>
      </div>
      <div className="flex flex-wrap items-baseline gap-1.5">
        <span className={cn("text-xl font-bold tabular-nums leading-none", highlight && "text-primary")}>{value}</span>
        {sub && <span className="whitespace-nowrap text-[11px] text-muted-foreground">{sub}</span>}
      </div>
      {alert ? (
        <div className="flex items-center gap-1 text-[10px] text-destructive"><IconAlertTriangle className="size-3 shrink-0" /><span className="leading-tight">{alert}</span></div>
      ) : trend && <p className="text-[10px] leading-tight text-muted-foreground">{trend}</p>}
    </div>
  );
}
