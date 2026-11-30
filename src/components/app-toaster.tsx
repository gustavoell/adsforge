"use client";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";

// avisos no canto de baixo à direita, 24px das bordas, raio 10, fundo do cartão e X à direita (como no painel de referência);
// o tema acompanha a classe `dark` do <html> (escolha do menu Tema), não só o do sistema
export function AppToaster() {
  const [escuro, setEscuro] = useState(true);
  useEffect(() => {
    const el = document.documentElement;
    const ler = () => setEscuro(el.classList.contains("dark"));
    ler();
    const o = new MutationObserver(ler);
    o.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => o.disconnect();
  }, []);
  return (
    <Toaster
      theme={escuro ? "dark" : "light"} position="bottom-right" richColors closeButton offset={{ right: 24, bottom: 24 }}
      // carregando com o arco girando do lucide, como na referência (não as 12 barrinhas do sonner)
      icons={{ loading: <Loader2 className="size-4 animate-spin" /> }}
      style={{ "--normal-bg": "var(--card)", "--normal-border": "var(--border)", "--normal-text": "var(--foreground)", "--border-radius": "10px" } as React.CSSProperties}
      toastOptions={{ classNames: { closeButton: "!left-auto !right-2 !top-1/2 !-translate-y-1/2 !translate-x-0" } }}
    />
  );
}
