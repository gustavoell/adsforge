import type { ReactNode } from "react";
import { Select } from "@/components/app/select";
import { DriveLogo } from "@/components/app/drive-logo";
import { IconBan, IconInfoCircle } from "@/components/icons/tabler";
import { IconBrandGoogleDrive, IconLifebuoy, IconPlugConnectedX } from "@/components/icons/tabler-configuracoes";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { btn, rotulo, SettingsCard } from "./settings-card";

// Recursos da referência que no AdsForge ficam só no visual: tudo desligado, sem ação, sem dado, nada salvo.

// primeiro bloco das telas inteiras indisponíveis, no formato dos avisos da referência
export function AvisoIndisponivel({ motivo }: { motivo: string }) {
  return (
    <div role="note" className="flex flex-col gap-6 rounded-xl border border-muted-foreground/20 bg-muted/30 py-6 text-card-foreground shadow-sm">
      <div className="p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><IconBan className="size-5 text-muted-foreground" /></div>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold">Indisponível no AdsForge <SeloIndisponivel /></p>
            <p className="mt-0.5 text-xs text-muted-foreground">{motivo}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// invólucro do controle desligado: a dica e o cursor ficam nele, porque o botão desabilitado não recebe o mouse
export const Desligado = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span title={INDISPONIVEL} className={cn("inline-flex cursor-not-allowed", className)}>{children}</span>
);

// Switch da referência, sempre desligado
export const ChaveDesligada = ({ label }: { label: string }) => (
  <Desligado>
    <button type="button" role="switch" aria-checked={false} aria-label={label} disabled aria-disabled
      className="inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent bg-input opacity-50 shadow-xs dark:bg-input/80">
      <span className="block size-4 translate-x-0 rounded-full bg-background dark:bg-foreground" />
    </button>
  </Desligado>
);

export function GoogleDrive() {
  return (
    <SettingsCard icon={DriveLogo} title={<>Google Drive <SeloIndisponivel /></>}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2 text-sm"><IconPlugConnectedX className="size-4 text-muted-foreground" />Não conectado</div>
        <Desligado><Button size="sm" className="h-8 gap-1.5 rounded-md px-2.5 text-sm" disabled aria-disabled><IconBrandGoogleDrive className="size-4" />Conectar ao Google Drive</Button></Desligado>
      </div>
      <p className="text-xs text-muted-foreground">Para importar do Drive, cole o link de compartilhamento do arquivo na Biblioteca de Mídia.</p>
    </SettingsCard>
  );
}

export function AcessoSuporte() {
  return (
    <SettingsCard icon={IconLifebuoy} title={<>Acesso ao Suporte AdsForge <SeloIndisponivel /></>} text="Liberação temporária de acesso para uma equipe de suporte entrar na sua conta.">
      <div role="note" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border bg-card px-4 py-3 text-sm">
        <IconInfoCircle className="size-4 translate-y-0.5" />
        <p className="text-xs text-muted-foreground">O AdsForge é uma ferramenta interna e não tem equipe de suporte externa.</p>
      </div>
      <div className="space-y-3">
        <div className="space-y-2">
          <label htmlFor="suporte-duracao" className={rotulo}>Duração da liberação</label>
          <Desligado className="w-full max-w-xs">
            <Select id="suporte-duracao" disabled defaultValue="" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30">
              {/* sem função no gatilho: este é um componente de servidor */}
              <option value=""><span className="text-muted-foreground">Selecione por quanto tempo liberar</span></option>
              {["30 minutos", "1 hora", "6 horas", "24 horas", "Tempo indefinido"].map((o) => <option key={o}>{o}</option>)}
            </Select>
          </Desligado>
        </div>
        <Desligado><Button className={btn} disabled aria-disabled>Liberar acesso</Button></Desligado>
      </div>
    </SettingsCard>
  );
}
