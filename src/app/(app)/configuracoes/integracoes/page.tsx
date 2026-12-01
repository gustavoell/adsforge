import type { Metadata } from "next";
import { IconAlertTriangle, IconCopy, IconPlus } from "@/components/icons/tabler";
import { IconKey } from "@/components/icons/tabler-dashboard";
import { SeloIndisponivel } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { AvisoIndisponivel, Desligado } from "../indisponiveis";
import { btn } from "../settings-card";

export const metadata: Metadata = { title: "Integrações/MCP" };

const cartao = "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm";
// exemplo genérico, sem endereço real
const EXEMPLO = `{
  "mcpServers": {
    "adsforge": {
      "url": "…",
      "headers": { "Authorization": "Bearer SUA_CHAVE" }
    }
  }
}`;

// /settings/integrations da referência: o AdsForge não emite chaves para assistentes de IA, então só no visual
export default function IntegracoesPage() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 lg:px-8">
      <AvisoIndisponivel motivo="O AdsForge não emite chaves de acesso para assistentes de IA." />

      <section className={cartao}>
        <div className="flex flex-row items-start justify-between gap-4 px-6">
          <div className="grid gap-2">
            <h2 className="flex items-center gap-2 leading-none font-semibold"><IconKey className="size-5 text-muted-foreground" />Chaves do assistente de IA<SeloIndisponivel /></h2>
            <p className="text-sm text-muted-foreground">Chaves que deixam um assistente de IA operar a sua conta.</p>
          </div>
          <Desligado><Button className={btn} disabled aria-disabled>Nova chave <IconPlus className="size-4" /></Button></Desligado>
        </div>
        <div className="px-6">
          <div role="note" className="mb-4 grid grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-500">
            <IconAlertTriangle className="size-4 translate-y-0.5" /><p>Recurso em teste: o funcionamento pode mudar.</p>
          </div>
          <div className="relative w-full overflow-x-auto">
            <table className="w-full table-auto caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr>{["Nome", "Permissão", "Status", "Último uso", "Expira"].map((h) => <th key={h} className="h-10 px-2 text-left align-middle font-medium whitespace-nowrap">{h}</th>)}<th className="h-10 px-2 text-right align-middle font-medium">Ações</th></tr>
              </thead>
              <tbody><tr><td colSpan={6} className="h-24 text-center text-muted-foreground">Nenhuma chave criada.</td></tr></tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={cartao}>
        <div className="grid gap-2 px-6">
          <h2 className="leading-none font-semibold">Como conectar</h2>
          <p className="text-sm text-muted-foreground">Configuração do servidor MCP no seu assistente.</p>
        </div>
        <div className="space-y-3 px-6">
          <p className="text-sm text-muted-foreground">Adicione um bloco como este em <code className="font-mono">mcpServers</code> do assistente.</p>
          <div className="relative">
            <pre className="rounded-md border bg-muted/50 p-3 text-xs break-words whitespace-pre-wrap">{EXEMPLO}</pre>
            <Desligado className="absolute top-2 right-2"><Button variant="ghost" size="icon" disabled aria-disabled aria-label="Copiar configuração"><IconCopy className="size-4" /></Button></Desligado>
          </div>
        </div>
      </section>
    </div>
  );
}
