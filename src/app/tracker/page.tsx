import type { Metadata } from "next";
import { HelpBubble } from "@/components/help-bubble";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: { absolute: "AdsForge" } };

// tela de "beta fechado" do Tracker da referência: só o layout, sem rota de ajuda nem lógica
export default function TrackerPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="flex flex-col items-center justify-center gap-4 px-4 py-20 text-center">
        <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden>
          <rect width="80" height="80" rx="16" fill="currentColor" className="text-muted/20" />
          <rect x="20" y="32" width="40" height="28" rx="4" stroke="currentColor" strokeWidth="2" className="text-muted-foreground/40" />
          <path d="M28 32V26a12 12 0 0 1 24 0v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-muted-foreground/40" />
          <circle cx="40" cy="46" r="4" fill="currentColor" className="text-muted-foreground/50" />
        </svg>
        <div className="flex max-w-sm flex-col items-center gap-2">
          <SeloIndisponivel />
          <h3 className="text-base font-semibold tracking-tight">Tracker indisponível no AdsForge</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">O rastreamento de vendas não faz parte desta ferramenta interna.</p>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled title={INDISPONIVEL} className="h-8 cursor-not-allowed px-3 text-sm disabled:pointer-events-auto">Ver como funciona</Button>
        </div>
      </div>
      <HelpBubble name="" />
    </div>
  );
}
