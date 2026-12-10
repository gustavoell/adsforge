import { toast } from "sonner";

// legacy method (textarea + execCommand): works where the Clipboard API is blocked (iframes, some embedded browsers)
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

// copies and notifies in the corner of the screen, as in the reference panel; `opts` goes to the toast (e.g. duration); `errorText`: failure text when the screen has its own
export async function copyText(text: string, msg = "Copiado para a área de transferência", opts?: Parameters<typeof toast.success>[1], errorText = "Não foi possível copiar"): Promise<boolean> {
  let ok = false;
  try {
    if (navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; }
  } catch { /* blocked: try the legacy method */ }
  if (!ok) ok = legacyCopy(text);
  if (ok) toast.success(msg, opts);
  else toast.error(errorText);
  return ok;
}
