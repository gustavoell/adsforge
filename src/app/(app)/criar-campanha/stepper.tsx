import { CalendarCheck2, Check, Folder, Image as ImageIcon, LayoutGrid } from "lucide-react";
import { progressPct, STEP_NAMES } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";

const ICONS = [ImageIcon, Folder, LayoutGrid, CalendarCheck2];

// todos os passos são clicáveis; a validação final continua no botão de criar
export function Stepper({ step, onGo, ok }: { step: number; onGo: (i: number) => void; ok?: boolean[] }) {
  const pct = progressPct(step);
  return (
    <nav aria-label="Passos" className="flex w-full items-start gap-3">
      <ol className="flex min-w-0 flex-1 items-start">
        {STEP_NAMES.map((name, i) => {
          const Icon = ICONS[i];
          // passo anterior só fica verde se estiver completo; pulado/incompleto fica âmbar
          const done = i < step && (ok?.[i] ?? true);
          const pending = i < step && !done;
          return (
            <li key={name} className={cn("flex items-start", i < STEP_NAMES.length - 1 && "flex-1")}>
              <button type="button" onClick={() => onGo(i)} aria-current={i === step ? "step" : undefined} aria-label={`Ir para ${name}`} className="group flex cursor-pointer flex-col items-center gap-1">
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-150 group-hover:scale-105", done ? "border-[#22c55e] bg-[#22c55e] text-white" : pending ? "border-amber-400 text-amber-400" : i === step ? "border-primary bg-primary text-primary-foreground shadow-[0_0_0_4px_rgba(24,119,242,.25),0_0_18px_rgba(24,119,242,.45)]" : "border-white/20 bg-background text-muted-foreground group-hover:border-primary/60 group-hover:text-foreground")}>
                  {done ? <Check className="size-[18px]" strokeWidth={3} /> : <Icon className="size-[18px]" />}
                </span>
                <span className={cn("text-[12px]", done ? "text-[#22c55e]" : pending ? "text-amber-400" : i === step ? "font-medium text-primary" : "text-muted-foreground")}>{name}</span>
              </button>
              {i < STEP_NAMES.length - 1 && <span aria-hidden className={cn("mx-2 mt-5 h-0.5 min-w-4 flex-1 rounded transition-colors", done ? "bg-[#22c55e]" : "bg-white/10")} />}
            </li>
          );
        })}
      </ol>
      {/* azul enquanto anda; verde no último passo (100%), como na referência */}
      <span className={cn("mt-2 rounded-full px-2 py-0.5 text-[12px] font-medium tabular-nums", pct === 100 ? "bg-[#22c55e]/15 text-[#22c55e]" : "bg-primary/15 text-primary")} aria-label={`Progresso ${pct}%`}>{pct}%</span>
    </nav>
  );
}
