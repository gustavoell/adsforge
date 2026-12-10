"use client";

import { useId, useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { votarArtigo } from "../actions";

const botao = cn(buttonVariants({ variant: "outline" }), "h-8 px-3");

// "Isso ajudou?" da referência: o agradecimento é só estado da tela (ao voltar ao artigo dá para votar de novo)
export function Feedback({ slug }: { slug: string }) {
  const id = useId();
  const [obrigado, setObrigado] = useState(false);
  const [erro, setErro] = useState(false);
  const [enviando, start] = useTransition();

  if (obrigado) return <p role="status" className="mt-7 border-t pt-5 text-sm font-semibold">Obrigado pelo retorno.</p>;

  const votar = (helpful: boolean) => start(async () => {
    setErro(false);
    const r = await votarArtigo(slug, helpful);
    if (r.ok) setObrigado(true);
    else setErro(true);
  });

  return (
    <div role="group" aria-labelledby={id} className="mt-7 flex flex-wrap items-center gap-3 border-t pt-5">
      <p id={id} className="text-sm font-semibold">Isso ajudou?</p>
      <div className="flex gap-2">
        <button type="button" disabled={enviando} onClick={() => votar(true)} className={botao}>Sim</button>
        <button type="button" disabled={enviando} onClick={() => votar(false)} className={botao}>Não</button>
      </div>
      {erro && <p role="alert" className="w-full text-[13px] text-[#c73a3d] dark:text-destructive">Não foi possível registrar seu voto. Tente de novo.</p>}
    </div>
  );
}
