"use client";
import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

// botão verde de ajuda no canto; some no Criar campanha (como no painel de referência), onde cobriria o "Próximo"
export function HelpBubble() {
  if (usePathname().startsWith("/criar-campanha")) return null;
  return (
    <Link href="/ajuda" aria-label="Ajuda" className="fixed right-6 bottom-6 z-30 flex size-11 items-center justify-center rounded-full bg-[#25d366] text-white shadow-lg shadow-black/40 transition-transform hover:scale-105">
      <MessageCircle className="size-5" />
    </Link>
  );
}
