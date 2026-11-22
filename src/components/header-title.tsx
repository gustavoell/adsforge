"use client";
import { usePathname } from "next/navigation";
import { menuItems } from "@/lib/menu";

// título da tela atual no cabeçalho, tirado do menu
export function HeaderTitle() {
  const path = usePathname();
  const item = menuItems.find((i) => path.startsWith(i.href));
  return <span className="text-[15px] font-semibold">{item?.label ?? ""}</span>;
}
