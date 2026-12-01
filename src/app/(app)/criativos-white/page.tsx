import type { Metadata } from "next";
import { IconPlus, IconRefresh } from "@/components/icons/tabler";
import { INDISPONIVEL } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { AvisoIndisponivel, cartao, desligado, Quadrado } from "./ui";

export const metadata: Metadata = { title: "Criativos white" };

// lista de presets white da referência, só visual: sem consulta, botões desligados
export default function CriativosWhitePage() {
  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Quadrado />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Criativos white</h1>
            <p className="text-sm text-muted-foreground">Presets de criativo para trocar anúncios em massa.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" disabled title={INDISPONIVEL} className={`h-8 gap-1.5 px-2.5 ${desligado}`}><IconRefresh className="mr-2 size-4" />Atualizar</Button>
          <Button type="button" disabled title={INDISPONIVEL} className={`h-8 border-0 px-2.5 ${desligado}`}><IconPlus className="mr-2 size-4" />Novo criativo white</Button>
        </div>
      </div>
      <AvisoIndisponivel />
      <div className={cartao}>
        <div className="grid gap-2 px-6">
          <div className="leading-none font-semibold">Presets cadastrados</div>
          <div className="text-sm text-muted-foreground">Cada preset reúne página, conjunto de produtos e textos do anúncio.</div>
        </div>
        <div className="px-6">
          <div className="py-10 text-center text-sm text-muted-foreground">Nenhum preset cadastrado.</div>
        </div>
      </div>
    </div>
  );
}
