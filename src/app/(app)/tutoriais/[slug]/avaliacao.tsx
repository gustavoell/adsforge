"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { avaliarTutorial } from "../actions";
import { proximaEstrela, resumoNota } from "../avaliacoes";
import { IconStar, IconStarFilled } from "../icones";

// estrelas 1..5 da referência: prévia no mouse/foco, tabindex móvel, clique salva (troca a nota anterior)
export function Avaliacao({ slug, media, total, minha: inicial }: { slug: string; media: number; total: number; minha: number }) {
  const [minha, setMinha] = useState(inicial);
  const [previa, setPrevia] = useState(0);
  const [, start] = useTransition();
  const botoes = useRef<(HTMLButtonElement | null)[]>([]);
  const pintadas = previa || minha;
  const focavel = previa || minha || 1; // o tabindex 0 acompanha a estrela focada (Shift+Tab sai do grupo)

  const salvar = (n: number) => {
    if (n === minha) return;
    const antes = minha;
    setMinha(n);
    start(async () => {
      const r = await avaliarTutorial(slug, n);
      if (r.ok) toast.success("Avaliação salva. Obrigado!");
      else { setMinha(antes); toast.error("Não foi possível salvar a avaliação. Tente de novo."); }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div
        role="radiogroup"
        aria-label="Sua avaliação deste vídeo"
        className="inline-flex items-center"
        onMouseLeave={() => setPrevia(0)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPrevia(0); }}
      >
        {[1, 2, 3, 4, 5].map((n) => {
          const Icone = n <= pintadas ? IconStarFilled : IconStar;
          return (
            <button
              key={n}
              ref={(el) => { botoes.current[n] = el; }}
              type="button"
              role="radio"
              aria-checked={minha === n}
              aria-label={`${n} de 5 estrelas`}
              tabIndex={n === focavel ? 0 : -1}
              onMouseEnter={() => setPrevia(n)}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setPrevia(n); }}
              onClick={() => salvar(n)}
              onKeyDown={(e) => {
                const p = proximaEstrela(previa || minha || 0, e.key);
                if (p === null) return;
                e.preventDefault();
                setPrevia(p);
                botoes.current[p]?.focus();
              }}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Icone className={cn("size-5", n <= pintadas ? "text-warning" : "text-muted-foreground")} />
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground" data-tutorial-rating-summary>{resumoNota(media, total)}</p>
    </div>
  );
}
