import { IconCheck, IconFolder, IconLayoutGrid, IconPhoto } from "@/components/icons/tabler";
import { progressPct, STEP_NAMES } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";

// window with ✓ (tabler browser-check) for the Ads step: lucide doesn't have this icon
const BrowserCheck = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M4 5a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1l0 -14" /><path d="M4 8h16" /><path d="M8 4v4" /><path d="M9.5 14.5l1.5 1.5l3 -3" />
  </svg>
);

const ICONS = [IconPhoto, IconFolder, IconLayoutGrid, BrowserCheck];
const LAST = STEP_NAMES.length - 1;

// like the reference: only visited steps are clickable; the ones before the current are green; no hover effect
export function Stepper({ step, onGo, visited }: { step: number; onGo: (i: number) => void; visited: ReadonlySet<number> }) {
  const pct = progressPct(step);
  return (
    <>
    {/* mobile: "Passo N de 4 · nome" and one bar per step; visited steps stay clickable */}
    <nav aria-label="Passos" className="flex flex-col gap-2 md:hidden">
      <p className="text-xs"><span className="font-semibold text-link">Passo {step + 1} de {STEP_NAMES.length}</span><span className="text-muted-foreground"> · {STEP_NAMES[step]}</span></p>
      <ol className="flex gap-1">
        {STEP_NAMES.map((name, i) => (
          <li key={name} className="flex-1">
            <button type="button" disabled={!visited.has(i)} onClick={() => onGo(i)} aria-label={`Ir para ${name}`} aria-current={i === step ? "step" : undefined} className="block h-6 w-full py-2.5 disabled:cursor-default">
              <span className={cn("block h-1 rounded-full", i < step ? "bg-success" : i === step ? "bg-primary" : "bg-accent")} />
            </button>
          </li>
        ))}
      </ol>
    </nav>
    <nav aria-label="Passos" className="hidden w-full items-start md:flex">
      <ol className="flex min-w-0 flex-1 items-start">
        {STEP_NAMES.map((name, i) => {
          const Icon = ICONS[i];
          const done = i < step, current = i === step, seen = visited.has(i);
          return (
            <li key={name} className={cn("flex items-start", i < LAST && "flex-1")}>
              {/* out of the Tab order, like the reference (Voltar/Continuar already reach each step by keyboard) */}
              <button type="button" tabIndex={-1} disabled={!seen} onClick={() => onGo(i)} aria-current={current ? "step" : undefined} aria-label={`Ir para ${name}`} className={cn("flex flex-col items-center gap-1.5 transition-all duration-300", seen ? "cursor-pointer" : "cursor-default")}>
                {/* like the reference: the ring pulses from 40px behind the circle (its sibling, not child) */}
                <span className="relative">
                  {current && <span aria-hidden className="absolute inset-0 animate-ping rounded-full border-2 border-primary/40" style={{ animationDuration: "2s" }} />}
                  <span className={cn("relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-300",
                    done ? "border-success/40 bg-success-soft text-success"
                    : current ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/25"
                    : seen ? "border-primary/50 bg-primary/5 text-primary/70"
                    : "border-muted-foreground/20 bg-muted/50 text-muted-foreground")}>
                    {done ? <IconCheck className="size-5" strokeWidth={2.5} /> : <Icon className="size-5" />}
                  </span>
                </span>
                <span className={cn("text-xs font-medium leading-4 transition-colors duration-300", done ? "text-success" : current ? "text-primary" : seen ? "text-primary/60" : "text-muted-foreground")}>{name}</span>
              </button>
              {/* track with animated fill: green after a completed step, light blue up to an already visited step */}
              {i < LAST && (
                <div aria-hidden className="flex-1 px-2 pt-[18px]">
                  <div className="relative h-0.5 overflow-hidden rounded-full bg-muted-foreground/15">
                    <div className={cn("absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out", done ? "w-full bg-success" : visited.has(i + 1) ? "w-full bg-primary/30" : "w-0 bg-primary")} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {/* blue while progressing; green on the last step (100%) */}
      <div className="pl-3 pt-1">
        <span className={cn("block rounded-full px-2.5 py-1 text-xs font-bold tabular-nums transition-colors duration-300", step === LAST ? "bg-success/15 text-success" : "bg-primary/10 text-primary")} aria-label={`Progresso ${pct}%`}>{pct}%</span>
      </div>
    </nav>
    </>
  );
}
