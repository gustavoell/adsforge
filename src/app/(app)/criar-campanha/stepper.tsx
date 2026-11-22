import { Check, FileText, Images, Layers, Megaphone } from "lucide-react";
import { progressPct, STEP_NAMES } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";

const ICONS = [Images, Megaphone, Layers, FileText];

// passos concluídos são clicáveis (voltar); os futuros só pelo "Próximo"
export function Stepper({ step, onGo }: { step: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Passos" className="flex w-full items-start gap-3">
      <ol className="flex min-w-0 flex-1 items-start">
        {STEP_NAMES.map((name, i) => {
          const Icon = ICONS[i];
          const done = i < step;
          return (
            <li key={name} className={cn("flex items-start", i < STEP_NAMES.length - 1 && "flex-1")}>
              <button type="button" disabled={i > step} onClick={() => onGo(i)} aria-current={i === step ? "step" : undefined} className={cn("flex flex-col items-center gap-1", i > step ? "cursor-default" : "hover:opacity-80")}>
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors", done ? "border-emerald-500 bg-emerald-500 text-white" : i === step ? "border-primary bg-primary text-primary-foreground" : "border-white/15 text-muted-foreground")}>
                  {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <span className={cn("text-[11px]", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>{name}</span>
              </button>
              {i < STEP_NAMES.length - 1 && <span aria-hidden className={cn("mx-2 mt-4 h-px min-w-4 flex-1 transition-colors", done ? "bg-emerald-500" : "bg-white/10")} />}
            </li>
          );
        })}
      </ol>
      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium tabular-nums text-primary" aria-label={`Progresso ${progressPct(step)}%`}>{progressPct(step)}%</span>
    </nav>
  );
}
