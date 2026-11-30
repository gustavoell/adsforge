import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// mesmo visual do selectClass (que mora num módulo client e não chega como texto num componente de servidor)
export const fieldClass = "h-9 w-full rounded-[8px] border border-input bg-secondary px-3 text-[14px] outline-none transition-colors not-data-[popup-open]:hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

export function SettingsCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h2 className="flex items-center gap-2 text-[16px] font-semibold"><Icon className="size-[18px]" /> {title}</h2>
      {text && <p className="mt-1 text-[14px] text-muted-foreground">{text}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
