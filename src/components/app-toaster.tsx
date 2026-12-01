"use client";
import { CircleCheck, Info, Loader2, OctagonX, TriangleAlert } from "lucide-react";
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
      theme={escuro ? "dark" : "light"} position="bottom-right" richColors closeButton duration={8000} offset={{ right: 24, bottom: 24 }}
      // ícones lucide de 16px da referência (não os svg cheios do sonner); carregando com o arco girando
      icons={{ success: <CircleCheck className="size-4" />, info: <Info className="size-4" />, warning: <TriangleAlert className="size-4" />, error: <OctagonX className="size-4" />, loading: <Loader2 className="size-4 animate-spin" /> }}
      // X centrado na vertical a 8px da direita: troca o translate(-35%,-35%) do sonner, que somava ao do Tailwind e tirava o X do lugar
      style={{ "--normal-bg": "var(--card)", "--normal-border": "var(--border)", "--normal-text": "var(--foreground)", "--border-radius": "10px", "--toast-close-button-transform": "translateY(-50%)" } as React.CSSProperties}
      // 36px à direita para o texto longo não passar por baixo do X
      toastOptions={{ classNames: { toast: "!pr-9", closeButton: "!left-auto !right-2 !top-1/2 opacity-70 hover:opacity-100" } }}
    />
  );
}
