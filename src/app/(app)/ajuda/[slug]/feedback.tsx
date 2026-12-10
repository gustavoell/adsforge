"use client";

import { useId, useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { voteArticle } from "../actions";

const buttonClass = cn(buttonVariants({ variant: "outline" }), "h-8 px-3");

// the reference's "Isso ajudou?": the thank-you is only screen state (coming back to the article allows voting again)
export function Feedback({ slug }: { slug: string }) {
  const id = useId();
  const [thanked, setThanked] = useState(false);
  const [error, setError] = useState(false);
  const [sending, start] = useTransition();

  if (thanked) return <p role="status" className="mt-7 border-t pt-5 text-sm font-semibold">Obrigado pelo retorno.</p>;

  const vote = (helpful: boolean) => start(async () => {
    setError(false);
    const r = await voteArticle(slug, helpful);
    if (r.ok) setThanked(true);
    else setError(true);
  });

  return (
    <div role="group" aria-labelledby={id} className="mt-7 flex flex-wrap items-center gap-3 border-t pt-5">
      <p id={id} className="text-sm font-semibold">Isso ajudou?</p>
      <div className="flex gap-2">
        <button type="button" disabled={sending} onClick={() => vote(true)} className={buttonClass}>Sim</button>
        <button type="button" disabled={sending} onClick={() => vote(false)} className={buttonClass}>Não</button>
      </div>
      {error && <p role="alert" className="w-full text-[13px] text-[#c73a3d] dark:text-destructive">Não foi possível registrar seu voto. Tente de novo.</p>}
    </div>
  );
}
