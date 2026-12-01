import type { Metadata } from "next";
import Link from "next/link";
import { IconArrowLeft, IconBolt, IconCheck } from "@/components/icons/tabler";
import { IconCrown, IconDiamond } from "@/components/icons/tabler-configuracoes";
import { IconRocket } from "@/components/icons/tabler-dashboard";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AvisoIndisponivel, ChaveDesligada, Desligado } from "../indisponiveis";

export const metadata: Metadata = { title: "Planos" };

const PLANOS = [
  { nome: "Plano 1", icon: IconRocket, cor: "from-blue-500 to-blue-600" },
  { nome: "Plano 2", icon: IconCrown, cor: "from-primary to-sky-400", destaque: true },
  { nome: "Plano 3", icon: IconBolt, cor: "from-purple-500 to-purple-600" },
  { nome: "Plano 4", icon: IconDiamond, cor: "from-amber-500 to-amber-600" },
];

// /pricing da referência, dentro da moldura: sem planos pagos no AdsForge, só o visual
export default function PlanosPage() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 lg:px-8">
      <AvisoIndisponivel motivo="O AdsForge não tem planos pagos: todos os recursos legítimos estão liberados para a equipe." />
      <Link href="/configuracoes/pagamento" className={buttonVariants({ variant: "ghost" })}><IconArrowLeft className="size-4" />Voltar</Link>
      <div className="text-center">
        <h2 className="mb-4 text-4xl font-bold md:text-5xl">Escolha seu plano</h2>
        <div className="flex items-center justify-center gap-4 text-sm">
          Mensal <ChaveDesligada label="Cobrança trimestral" /> Trimestral
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        {PLANOS.map((p) => (
          <div key={p.nome} className={cn("relative flex flex-col gap-6 rounded-xl border bg-card py-6 shadow-sm", p.destaque && "ring-2 ring-primary")}>
            <div className="flex items-center gap-2 px-6">
              <span className={cn("flex size-8 items-center justify-center rounded-lg bg-gradient-to-br text-white", p.cor)}><p.icon className="size-4" /></span>
              <span className="font-semibold">{p.nome}</span>
            </div>
            <p className="px-6 text-4xl font-bold">—<span className="text-base font-normal text-muted-foreground">/mês</span></p>
            <ul className="flex-1 space-y-3 px-6">
              {[1, 2, 3, 4].map((n) => <li key={n} className="flex items-center gap-2 text-muted-foreground"><IconCheck className="size-5 text-primary" />—</li>)}
            </ul>
            <div className="px-6">
              <Desligado className="w-full"><Button className="h-9 w-full" variant={p.destaque ? "default" : "secondary"} disabled aria-disabled>Escolher plano</Button></Desligado>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
