import type { Metadata } from "next";
import { HelpBubble } from "@/components/help-bubble";
import { Pagina404 } from "@/components/pagina-404";

// a aba da referência mostra só o nome do produto
export const metadata: Metadata = { title: { absolute: "AdsForge" } };

// rota que não existe (e notFound() fora do app): sem menu, mas com o botão de atendimento, como na referência
export default function NotFound() {
  return (
    <>
      <Pagina404 className="min-h-screen" />
      <HelpBubble name="" />
    </>
  );
}
