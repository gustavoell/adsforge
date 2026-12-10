import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconAlertTriangle } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";

// KPI do dashboard (componente "KPI" do Figma): ícone pequeno junto do rótulo, número grande tabular com o secundário ao lado,
// e embaixo o alerta (vermelho) ou, sem alerta, a linha de tendência
export function Kpi({ label, icon: Icon, value, sub, alert, trend, highlight }: {
  label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; value: ReactNode; sub?: ReactNode; alert?: ReactNode; trend?: ReactNode; highlight?: boolean;
}) {
  return (
    <div data-numeros className={cn("flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-card p-4 transition-colors md:px-5", highlight && "border-primary/40 bg-primary-soft")}>
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className={cn("size-4 shrink-0", highlight && "text-link")} />
        <p className="truncate text-[13px] leading-[18px]">{label}</p>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-2xl leading-8 font-semibold tracking-tight md:text-[28px]">{value}</span>
        {sub && <span className="text-[13px] text-muted-foreground">{sub}</span>}
      </div>
      {alert ? (
        <div className="flex items-start gap-1 text-xs leading-4 text-destructive"><IconAlertTriangle className="mt-px size-3.5 shrink-0" /><span>{alert}</span></div>
      ) : trend && <p className="text-xs leading-4 text-subtle-foreground">{trend}</p>}
    </div>
  );
}
