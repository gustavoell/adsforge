import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { IconChevronRight, IconLoader2 } from "@/components/icons/tabler";

// carregamento da referência: a moldura da página aparece na hora, com os cabeçalhos inteiros dos cartões e um spinner em cada KPI, no gráfico e na atividade
const card = "rounded-[14px] border border-border bg-card shadow-sm";
const Gira = ({ className }: { className: string }) => <IconLoader2 className={`${className} animate-spin text-muted-foreground`} />;

export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {["Contas ativas", "Produtividade", "Taxa de aprovação", "Slots de página"].map((t, i) => (
          <div key={t} className={`flex min-w-0 flex-col gap-2 rounded-[10px] border p-3 ${i === 1 ? "border-primary/30 bg-primary/5" : "border-border bg-card"}`}>
            <div className="flex items-center gap-2">
              <div className={`size-8 shrink-0 rounded-md ${i === 1 ? "bg-primary/10" : "bg-muted"}`} />
              <p className="text-[10px] font-semibold uppercase leading-tight tracking-wider text-muted-foreground">{t}</p>
            </div>
            <div className="flex items-baseline"><Gira className="size-4" /></div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3 lg:gap-6">
        <div className={`@container/card flex flex-col gap-6 py-6 lg:col-span-2 ${card}`}>
          {/* mesmo cabeçalho do chart.tsx; o período só vale depois de carregar, então os controles ficam desligados */}
          <div className="grid grid-cols-[1fr_auto] items-start gap-1.5 px-6">
            <h2 className="leading-none font-semibold">Campanhas Criadas</h2>
            <p className="text-sm text-muted-foreground">0 campanhas</p>
            <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
              <div role="group" className="hidden @[767px]/card:flex">
                {[90, 30, 7].map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={d === 30} disabled className="h-9 border border-input px-4 text-sm font-medium whitespace-nowrap not-first:border-l-0 first:rounded-l-[8px] last:rounded-r-[8px] aria-checked:bg-accent">
                    Últimos {d} dias
                  </button>
                ))}
              </div>
              <div aria-hidden className="inline-flex h-8 w-40 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-5 whitespace-nowrap shadow-xs @[767px]/card:hidden dark:bg-input/30">
                Últimos 30 dias <ChevronDown className="size-4 shrink-0 text-muted-foreground opacity-50" />
              </div>
            </div>
          </div>
          <div className="flex h-[280px] items-center justify-center px-6"><Gira className="size-8" /></div>
        </div>
        <div className={`flex flex-col gap-6 py-6 ${card}`}>
          <div className="flex items-center justify-between px-6 pb-3">
            <h2 className="text-base font-semibold">Atividade Recente</h2>
            <Link href="/fila" className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium outline-none transition-[color,box-shadow] hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50">
              Ver todas <IconChevronRight className="ml-1 size-4" />
            </Link>
          </div>
          <div className="flex items-center justify-center py-8"><Gira className="size-6" /></div>
        </div>
      </div>
    </div>
  );
}
