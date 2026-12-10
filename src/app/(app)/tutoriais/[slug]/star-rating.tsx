"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { rateTutorial } from "../actions";
import { nextStar, ratingSummary } from "../ratings";
import { IconStar, IconStarFilled } from "../icons";

// the reference's 1..5 stars: preview on hover/focus, roving tabindex, click saves (replaces the previous rating)
export function StarRating({ slug, media: average, total, mine: initial }: { slug: string; media: number; total: number; mine: number }) {
  const [mine, setMine] = useState(initial);
  const [preview, setPreview] = useState(0);
  const [, start] = useTransition();
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const filled = preview || mine;
  const focusable = preview || mine || 1; // tabindex 0 follows the focused star (Shift+Tab leaves the group)

  const save = (n: number) => {
    if (n === mine) return;
    const previous = mine;
    setMine(n);
    start(async () => {
      const r = await rateTutorial(slug, n);
      if (r.ok) toast.success("Avaliação salva. Obrigado!");
      else { setMine(previous); toast.error("Não foi possível salvar a avaliação. Tente de novo."); }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div
        role="radiogroup"
        aria-label="Sua avaliação deste vídeo"
        className="inline-flex items-center"
        onMouseLeave={() => setPreview(0)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPreview(0); }}
      >
        {[1, 2, 3, 4, 5].map((n) => {
          const StarIcon = n <= filled ? IconStarFilled : IconStar;
          return (
            <button
              key={n}
              ref={(el) => { buttonRefs.current[n] = el; }}
              type="button"
              role="radio"
              aria-checked={mine === n}
              aria-label={`${n} de 5 estrelas`}
              tabIndex={n === focusable ? 0 : -1}
              onMouseEnter={() => setPreview(n)}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setPreview(n); }}
              onClick={() => save(n)}
              onKeyDown={(e) => {
                const p = nextStar(preview || mine || 0, e.key);
                if (p === null) return;
                e.preventDefault();
                setPreview(p);
                buttonRefs.current[p]?.focus();
              }}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <StarIcon className={cn("size-5", n <= filled ? "text-warning" : "text-muted-foreground")} />
            </button>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground" data-tutorial-rating-summary>{ratingSummary(average, total)}</p>
    </div>
  );
}
