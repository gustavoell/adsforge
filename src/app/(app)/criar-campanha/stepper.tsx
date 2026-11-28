import { AppWindow, Check, Folder, Image as ImageIcon, LayoutGrid } from "lucide-react";
import { progressPct, STEP_NAMES } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";

const ICONS = [ImageIcon, Folder, LayoutGrid, AppWindow];
const LAST = STEP_NAMES.length - 1;

// como na referência: só passos já visitados são clicáveis; os anteriores ao atual ficam verdes; sem efeito de hover
export function Stepper({ step, onGo, visited }: { step: number; onGo: (i: number) => void; visited: ReadonlySet<number> }) {
  const pct = progressPct(step);
  return (
    <nav aria-label="Passos" className="flex w-full items-start">
      <ol className="flex min-w-0 flex-1 items-start">
        {STEP_NAMES.map((name, i) => {
          const Icon = ICONS[i];
          const done = i < step, current = i === step, seen = visited.has(i);
          return (
            <li key={name} className={cn("flex items-start", i < LAST && "flex-1")}>
              <button type="button" disabled={!seen} onClick={() => onGo(i)} aria-current={current ? "step" : undefined} aria-label={`Ir para ${name}`} className={cn("flex flex-col items-center gap-1.5", seen ? "cursor-pointer" : "cursor-default")}>
                <span className={cn("relative flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300",
                  done ? "border-[#4ade80] bg-[#4ade80] text-[#06210f]"
                  : current ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                  : seen ? "border-primary/50 bg-primary/5 text-primary/70"
                  : "border-muted-foreground/20 bg-muted/50 text-muted-foreground")}>
                  {current && <span aria-hidden className="absolute inset-0 animate-ping rounded-full border-2 border-primary/40" style={{ animationDuration: "2s" }} />}
                  {done ? <Check className="size-5" strokeWidth={2.5} /> : <Icon className="size-5" />}
                </span>
                <span className={cn("text-xs font-medium leading-4", done ? "text-[#4ade80]" : current ? "text-primary" : seen ? "text-primary/60" : "text-muted-foreground")}>{name}</span>
              </button>
              {/* trilho com preenchimento animado: verde depois de passo concluído, azul claro até um passo já visitado */}
              {i < LAST && (
                <div aria-hidden className="flex-1 px-2 pt-[18px]">
                  <div className="relative h-0.5 overflow-hidden rounded-full bg-muted-foreground/15">
                    <div className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out", done ? "w-full bg-[#4ade80]" : visited.has(i + 1) ? "w-full bg-primary/30" : "w-0")} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {/* azul enquanto anda; verde no último passo (100%) */}
      <div className="pl-3 pt-1">
        <span className={cn("block rounded-full px-2.5 py-1 text-xs font-bold tabular-nums", step === LAST ? "bg-[#4ade80]/15 text-[#4ade80]" : "bg-primary/10 text-primary")} aria-label={`Progresso ${pct}%`}>{pct}%</span>
      </div>
    </nav>
  );
}
