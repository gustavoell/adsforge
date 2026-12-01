import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { Abas, Faixa } from "./abas";

// faixa de abas compartilhada por todas as telas de Configurações, como na referência
export default async function ConfiguracoesLayout({ children }: { children: ReactNode }) {
  await connection();
  const dono = (await requireMember()).role === "dono";
  return (
    // -m cancela o padding do <main>: a faixa ocupa a largura toda e gruda no topo ao rolar, como na referência
    <div className="-m-4 lg:-m-6">
      <div className="sticky top-0 z-10 border-b border-border/50 bg-background">
        <div className="mx-auto w-full max-w-5xl px-4 lg:px-8">
          {/* useSearchParams pede Suspense; o reserva é a mesma faixa sem aba ativa */}
          <Suspense fallback={<Faixa dono={dono} ativa={null} />}><Abas dono={dono} /></Suspense>
        </div>
      </div>
      {children}
    </div>
  );
}
