import type { ReactNode, SVGProps } from "react";

// mesmo visual do selectClass (que mora num módulo client e não chega como texto num componente de servidor)
export const fieldClass = "h-9 w-full rounded-[8px] border border-input bg-secondary px-3 text-[14px] outline-none transition-colors not-data-[popup-open]:hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

// Label da referência
export const rotulo = "flex items-center gap-2 text-sm leading-none font-medium select-none";
// botões de texto da referência: px-4 gap-2 (o Button padrão do AdsForge é px-3 gap-1.5)
export const btn = "gap-2 px-4";

// Card da referência: cabeçalho (ícone 20 muted + título leading-none, descrição 8px abaixo) e conteúdo 24px abaixo
export function SettingsCard({ icon: Icon, title, text, children }: { icon: (p: SVGProps<SVGSVGElement>) => ReactNode; title: ReactNode; text?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm">
      <div className="grid auto-rows-min gap-2 px-6">
        <h2 className="flex items-center gap-2 leading-none font-semibold"><Icon className="size-5 text-muted-foreground" /> {title}</h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </div>
      <div className="space-y-4 px-6">{children}</div>
    </section>
  );
}
