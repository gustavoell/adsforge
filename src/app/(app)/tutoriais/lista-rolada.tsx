"use client";

import type { ComponentProps } from "react";

// a lista da playlist abre rolada até o vídeo atual, como na referência; mexe só na rolagem da própria lista, nunca na da página
export function ListaRolada(props: ComponentProps<"ol">) {
  return (
    <ol
      {...props}
      ref={(ol) => {
        const it = ol?.querySelector<HTMLElement>("[aria-current]");
        // mesmo cálculo da referência: item a 1/3 do topo; o navegador limita entre 0 e a rolagem máxima
        if (ol && it) ol.scrollTop = it.offsetTop - ol.clientHeight / 3;
      }}
    />
  );
}
