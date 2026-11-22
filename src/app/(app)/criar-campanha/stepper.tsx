import { Check, FileText, Images, Layers, Megaphone } from "lucide-react";
import { progressPct, STEP_NAMES } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";

const ICONS = [Images, Megaphone, Layers, FileText];

// passos concluídos são clicáveis (voltar); os futuros só pelo "Próximo"
export function Stepper({ step, onGo }: { step: number; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Passos" className="flex items-center gap-3 rounded-xl border border-white/8 bg-card px-4 py-3">
      <ol className="flex min-w-0 flex-1 items-center">
        {STEP_NAMES.map((name, i) => {
          const Icon = ICONS[i];
          const done = i < step;
          return (
            <li key={name} className={cn("flex items-center", i < STEP_NAMES.length - 1 && "flex-1")}>
              <button
                type="button" disabled={i > step} onClick={() => onGo(i)} aria-current={i === step ? "step" : undefined}
                className={cn("flex items-center gap-2 rounded-lg px-1 py-1 text-sm transition-colors", i > step ? "cursor-default text-muted-foreground" : "hover:bg-muted/40", i === step && "font-medium")}
              >
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors", done ? "border-primary bg-primary text-primary-foreground" : i === step ? "border-primary bg-primary/15 text-primary" : "border-white/15")}>
                  {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                </span>
                <span className="hidden sm:inline">{name}</span>
              </button>
              {i < STEP_NAMES.length - 1 && <span aria-hidden className={cn("mx-2 h-0.5 min-w-4 flex-1 rounded transition-colors", done ? "bg-primary" : "bg-white/10")} />}
            </li>
          );
        })}
      </ol>
      <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-medium tabular-nums text-primary" aria-label={`Progresso ${progressPct(step)}%`}>{progressPct(step)}%</span>
    </nav>
  );
}
