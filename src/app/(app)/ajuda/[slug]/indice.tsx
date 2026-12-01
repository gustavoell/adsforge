"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// índice "Neste artigo" da referência: marca o último subtítulo que já passou do topo (abaixo do cabeçalho fixo);
// o clique é uma âncora comum (pula na hora e põe #id na URL; o scroll-mt-24 do subtítulo deixa 96px livres)
export function Indice({ itens }: { itens: { id: string; rotulo: string }[] }) {
  const [ativo, setAtivo] = useState(itens[0]?.id);
  useEffect(() => {
    const area = document.querySelector("main")?.parentElement; // a área que rola é a casca, não a janela
    if (!area) return;
    const medir = () => {
      const topo = area.getBoundingClientRect().top + 100;
      let atual = itens[0]?.id;
      for (const it of itens) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= topo) atual = it.id;
      }
      setAtivo(atual);
    };
    medir();
    area.addEventListener("scroll", medir, { passive: true });
    return () => area.removeEventListener("scroll", medir);
  }, [itens]);

  return (
    <nav aria-label="Neste artigo" className="hidden lg:block">
      <p className="mb-3 font-mono text-[11px] font-medium tracking-[0.16em] text-[#646b7d] uppercase dark:text-[#8b94a7]">Neste artigo</p>
      <ul>
        {itens.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`} onClick={() => setAtivo(it.id)} aria-current={it.id === ativo ? "location" : undefined}
              className={cn("block py-1.5 text-[13px] break-words transition-colors", it.id === ativo ? "border-l-2 border-[#00a6e2] pl-[12px] font-semibold text-foreground" : "border-l pl-[13px] text-[#646b7d] hover:border-[#00a6e2] hover:text-foreground dark:text-[#8b94a7]")}
            >
              {it.rotulo}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
