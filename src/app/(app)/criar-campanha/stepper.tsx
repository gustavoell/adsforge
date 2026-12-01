import { IconCheck, IconFolder, IconLayoutGrid, IconPhoto } from "@/components/icons/tabler";
import { progressPct, STEP_NAMES } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";

// janela com ✓ (tabler browser-check) do passo Anúncios: o lucide não tem esse ícone
const BrowserCheck = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 5a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1l0 -14" /><path d="M4 8h16" /><path d="M8 4v4" /><path d="M9.5 14.5l1.5 1.5l3 -3" />
  </svg>
);

const ICONS = [IconPhoto, IconFolder, IconLayoutGrid, BrowserCheck];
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
              {/* fora da ordem do Tab, como na referência (Voltar/Continuar já levam a cada passo pelo teclado) */}
              <button type="button" tabIndex={-1} disabled={!seen} onClick={() => onGo(i)} aria-current={current ? "step" : undefined} aria-label={`Ir para ${name}`} className={cn("flex flex-col items-center gap-1.5 transition-all duration-300", seen ? "cursor-pointer" : "cursor-default")}>
                {/* como na referência: o anel pulsa a partir de 40px por trás do círculo (irmão dele, não filho) */}
                <span className="relative">
                  {current && <span aria-hidden className="absolute inset-0 animate-ping rounded-full border-2 border-primary/40" style={{ animationDuration: "2s" }} />}
                  <span className={cn("relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300",
                    done ? "border-[#4ade80] bg-[#4ade80] text-[#06210f]"
                    : current ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : seen ? "border-primary/50 bg-primary/5 text-primary/70"
                    : "border-muted-foreground/20 bg-muted/50 text-muted-foreground")}>
                    {done ? <IconCheck className="size-5" strokeWidth={2.5} /> : <Icon className="size-5" />}
                  </span>
                </span>
                <span className={cn("text-xs font-medium leading-4 transition-colors duration-300", done ? "text-[#4ade80]" : current ? "text-primary" : seen ? "text-primary/60" : "text-muted-foreground")}>{name}</span>
              </button>
              {/* trilho com preenchimento animado: verde depois de passo concluído, azul claro até um passo já visitado */}
              {i < LAST && (
                <div aria-hidden className="flex-1 px-2 pt-[18px]">
                  <div className="relative h-0.5 overflow-hidden rounded-full bg-muted-foreground/15">
                    <div className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out", done ? "w-full bg-[#4ade80]" : visited.has(i + 1) ? "w-full bg-primary/30" : "w-0 bg-primary")} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {/* azul enquanto anda; verde no último passo (100%) */}
      <div className="pl-3 pt-1">
        <span className={cn("block rounded-full px-2.5 py-1 text-xs font-bold tabular-nums transition-colors duration-300", step === LAST ? "bg-[#4ade80]/15 text-[#4ade80]" : "bg-primary/10 text-primary")} aria-label={`Progresso ${pct}%`}>{pct}%</span>
      </div>
    </nav>
  );
}
