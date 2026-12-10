import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// same design as the dashboard KPI: the icon sits with the label, no colored box
export function KpiCard({ label, value, hint, icon: Icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon }) {
  return (
    <div data-numeros className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4 md:px-5">
      <div className="flex items-center gap-2 text-muted-foreground">
        {Icon && <Icon className="size-4 shrink-0" />}
        <span className="truncate text-[13px] leading-[18px]">{label}</span>
      </div>
      <div className="text-2xl leading-8 font-semibold tracking-tight">{value}</div>
      {hint && <p className="text-xs leading-4 text-subtle-foreground">{hint}</p>}
    </div>
  );
}
