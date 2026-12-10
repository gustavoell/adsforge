"use client";
import { usePathname } from "next/navigation";
import { menuItems } from "@/lib/menu";

// header titles that differ from the menu label (as in the reference)
// (exact route keys take precedence over the menu item)
const TITLES: Record<string, string> = {
  "/criar-campanha": "Nova Campanha",
  "/configuracoes/pagamento": "Pagamento",
  "/configuracoes/pagamento/cancelar": "Assinatura",
  "/configuracoes/integracoes": "Integrações/MCP",
  "/configuracoes/protecao": "Anti-Spy / Anti-Clone",
  "/configuracoes/planos": "Planos",
};

// title of the current screen in the header (the page h1), taken from the menu
export function HeaderTitle() {
  const path = usePathname();
  const item = menuItems.find((i) => path.startsWith(i.href));
  return <h1 className="min-w-0 truncate text-base leading-tight font-semibold tracking-tight md:text-xl">{TITLES[path] ?? TITLES[item?.href ?? ""] ?? item?.label ?? ""}</h1>;
}
