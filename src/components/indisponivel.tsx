import { cn } from "@/lib/utils";

// Recursos da referência que o AdsForge mostra só no visual (servem para driblar a Meta ou não se aplicam
// a uma ferramenta interna): o controle aparece desligado, com este texto na dica, e nada é salvo.
export const INDISPONIVEL = "Indisponível no AdsForge";

// selo no padrão dos selos da referência (9px, negrito, maiúsculas)
export function SeloIndisponivel({ className }: { className?: string }) {
  return (
    <span title={INDISPONIVEL} className={cn("inline-flex items-center rounded border border-muted-foreground/15 bg-muted px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-muted-foreground/70 uppercase", className)}>
      Indisponível
    </span>
  );
}
