import type { ReactNode, SVGProps } from "react";

// same look as selectClass (which lives in a client module and does not reach a server component as text)
export const fieldClass = "h-9 w-full rounded-[8px] border border-input bg-secondary px-3 text-[14px] outline-none transition-colors not-data-[popup-open]:hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

// the reference's Label
export const labelClass = "flex items-center gap-2 text-sm leading-none font-medium select-none";
// the reference's text buttons: px-4 gap-2 (AdsForge's default Button is px-3 gap-1.5)
export const btn = "gap-2 px-4";

// the reference's Card: header (muted 20 icon + leading-none title, description 8px below) and content 24px below
export function SettingsCard({ icon: Icon, title, text, children }: { icon: (p: SVGProps<SVGSVGElement>) => ReactNode; title: ReactNode; text?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground">
      <div className="grid auto-rows-min gap-2 px-6">
        <h2 className="flex items-center gap-2 leading-none font-semibold"><Icon className="size-5 text-muted-foreground" /> {title}</h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </div>
      <div className="space-y-4 px-6">{children}</div>
    </section>
  );
}
