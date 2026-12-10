"use client";
import { usePathname } from "next/navigation";
import { menuItems } from "@/lib/menu";

// títulos do topo que diferem do rótulo do menu (como na referência)
// (chaves exatas de rota valem antes do item do menu)
const TITULO: Record<string, string> = {
  "/criar-campanha": "Nova Campanha",
  "/configuracoes/pagamento": "Pagamento",
  "/configuracoes/pagamento/cancelar": "Assinatura",
  "/configuracoes/integracoes": "Integrações/MCP",
  "/configuracoes/protecao": "Anti-Spy / Anti-Clone",
  "/configuracoes/planos": "Planos",
};

// título da tela atual no cabeçalho (o h1 da página), tirado do menu
export function HeaderTitle() {
  const path = usePathname();
  const item = menuItems.find((i) => path.startsWith(i.href));
  return <h1 className="min-w-0 truncate text-base leading-tight font-semibold tracking-tight md:text-xl">{TITULO[path] ?? TITULO[item?.href ?? ""] ?? item?.label ?? ""}</h1>;
}
