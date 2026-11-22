import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function KpiCard({ label, value, hint, icon: Icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex items-center gap-4 rounded-[14px] border border-border bg-background p-4 transition-colors hover:border-primary/40">
      {Icon && (
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[10px] bg-primary/15 text-primary">
          <Icon className="size-[18px]" />
        </span>
      )}
      <div className="min-w-0">
        <div className="text-[14px] text-muted-foreground">{label}</div>
        <div className="text-2xl leading-8 font-bold tabular-nums">{value}</div>
        {hint && <p className="text-[12px] text-subtle-foreground">{hint}</p>}
      </div>
    </div>
  );
}
