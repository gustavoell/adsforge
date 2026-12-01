import type { Metadata } from "next";
import { Select } from "@/components/app/select";
import { IconRefresh } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { SeloIndisponivel } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { AvisoIndisponivel, ChaveDesligada, Desligado } from "../indisponiveis";
import { btn, rotulo } from "../settings-card";

export const metadata: Metadata = { title: "Automação" };

const cartao = "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm";
const caixa = "rounded-lg border p-4";

function Linha({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div><p className={rotulo}>{titulo}</p><p className="mt-1 text-xs text-muted-foreground">{texto}</p></div>
      <ChaveDesligada label={titulo} />
    </div>
  );
}

// /settings/automation da referência: reenvio e troca automática de anúncio rejeitado servem para contornar a revisão da Meta, então só no visual
export default function AutomacaoPage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 lg:px-8">
      <AvisoIndisponivel motivo="Reenvio automático e troca de criativos rejeitados não fazem parte do AdsForge: anúncios rejeitados seguem a revisão normal da Meta." />

      <section className={cartao}>
        <div className="grid gap-2 px-6">
          <h2 className="flex items-center gap-2 leading-none font-semibold"><IconShieldCheck className="size-5 text-muted-foreground" />Recuperação de anúncio rejeitado<SeloIndisponivel /></h2>
          <p className="text-sm text-muted-foreground">Ações automáticas quando um anúncio é rejeitado pela Meta.</p>
        </div>
        <div className="space-y-6 px-6">
          <div className={caixa}><Linha titulo="Ativar recuperação automática" texto="Desligado no AdsForge." /></div>
          <div className="space-y-6 opacity-50">
            <div className="grid max-w-sm gap-2">
              <label htmlFor="reenvios" className={rotulo}>Reenviar o mesmo anúncio (vezes)</label>
              <Desligado className="w-full"><input id="reenvios" type="number" disabled aria-disabled placeholder="—" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs dark:bg-input/30" /></Desligado>
            </div>
            <div className={caixa}><Linha titulo="Trocar a mídia do anúncio" texto="Desligado no AdsForge." /></div>
            <div className={`space-y-4 ${caixa}`}>
              <Linha titulo="Pausar o anúncio depois da troca" texto="Desligado no AdsForge." />
              <div className="grid max-w-sm gap-2">
                <label htmlFor="pausa" className={rotulo}>Pausa automática por tempo</label>
                <Desligado><Select id="pausa" disabled defaultValue="off" className="h-9 rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30"><option value="off">Desligado</option></Select></Desligado>
              </div>
            </div>
            <div className="flex justify-end"><Desligado><Button className={btn} disabled aria-disabled>Salvar</Button></Desligado></div>
          </div>
        </div>
      </section>

      <section className={cartao}>
        <div className="flex flex-row items-center justify-between gap-4 px-6">
          <div className="grid gap-2">
            <h2 className="text-base font-semibold">Recuperações recentes</h2>
            <p className="text-sm text-muted-foreground">Anúncios acompanhados por esta automação.</p>
          </div>
          <Desligado><Button variant="outline" size="sm" className="h-8 w-[38px]" disabled aria-disabled aria-label="Atualizar"><IconRefresh className="size-4" /></Button></Desligado>
        </div>
        <p className="px-6 text-sm text-muted-foreground">Nenhum anúncio monitorado ainda.</p>
      </section>
    </div>
  );
}
