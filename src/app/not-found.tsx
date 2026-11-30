import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Página não encontrada" };

// rota que não existe (e notFound() fora do app); a versão dentro do menu fica em (app)/not-found.tsx
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-semibold text-muted-foreground">404</p>
      <h1 className="text-lg font-semibold">Página não encontrada</h1>
      <p className="text-sm text-muted-foreground">O endereço não existe ou foi removido.</p>
      <Link href="/dashboard" className="text-sm text-primary hover:underline">Voltar ao Dashboard</Link>
    </div>
  );
}
