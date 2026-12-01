import { toast } from "sonner";

// método antigo (textarea + execCommand): funciona onde a Clipboard API é bloqueada (iframes, alguns navegadores embutidos)
function legacyCopy(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

// copia e avisa no canto da tela, como no painel de referência; `opts` vai para o aviso (ex.: duração); `erro`: texto da falha quando a tela tem o seu
export async function copyText(text: string, msg = "Copiado para a área de transferência", opts?: Parameters<typeof toast.success>[1], erro = "Não foi possível copiar"): Promise<boolean> {
  let ok = false;
  try {
    if (navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; }
  } catch { /* bloqueada: tenta o método antigo */ }
  if (!ok) ok = legacyCopy(text);
  if (ok) toast.success(msg, opts);
  else toast.error(erro);
  return ok;
}
