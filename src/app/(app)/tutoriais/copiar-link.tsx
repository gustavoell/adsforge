"use client";

import { IconLink } from "@/components/icons/tabler-configuracoes";
import { buttonVariants } from "@/components/ui/button";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";

// rótulo fixo; o aviso no canto confirma a cópia, como na referência
export function CopiarLink() {
  return (
    <button type="button" onClick={() => void copyText(window.location.href, "Link copiado", undefined, "Não foi possível copiar. Copie o endereço pela barra do navegador.")} className={cn(buttonVariants({ variant: "outline" }), "h-8 gap-1.5 px-2.5")}>
      <IconLink />Copiar link
    </button>
  );
}
