import { IconInfoCircle } from "@/components/icons/tabler";
import { IconPalette } from "@/components/icons/tabler-midia-criar";
import { SeloIndisponivel } from "@/components/indisponivel";

// Criativos white da referência: no AdsForge só o layout, tudo desligado e nada salvo
export function AvisoIndisponivel() {
  return (
    <div role="note" className="mb-6 flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
      <IconInfoCircle className="size-4 shrink-0" />
      <p><strong className="font-semibold text-foreground">Indisponível no AdsForge.</strong> Esta tela existe só para manter o layout da referência: nada aqui é salvo.</p>
      <SeloIndisponivel className="ml-auto shrink-0" />
    </div>
  );
}

export const Quadrado = () => <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10"><IconPalette className="size-5 text-primary" /></div>;

export const cartao = "flex flex-col gap-6 rounded-xl border border-border bg-card py-6 text-card-foreground shadow-sm";
export const desligado = "disabled:pointer-events-auto disabled:cursor-not-allowed";
