"use client";
import { usePathname } from "next/navigation";
import { menuItems } from "@/lib/menu";

// títulos do topo que diferem do rótulo do menu (como na referência)
const TITULO: Record<string, string> = { "/criar-campanha": "Nova Campanha" };

// título da tela atual no cabeçalho (o h1 da página), tirado do menu
export function HeaderTitle() {
  const path = usePathname();
  const item = menuItems.find((i) => path.startsWith(i.href));
  return <h1 className="text-base leading-tight font-semibold">{TITULO[item?.href ?? ""] ?? item?.label ?? ""}</h1>;
}
