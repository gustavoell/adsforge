"use client"; // limite de erro do Next precisa ser componente de cliente

import Link from "next/link";
import { Button } from "@/components/ui/button";

// falha ao montar a tela; a mensagem real fica nos logs do servidor (o digest liga os dois)
export default function Erro({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Algo deu errado ao abrir esta tela</h1>
      <p className="text-sm text-muted-foreground">Tente de novo. Se continuar, avise o dono da conta{digest ? ` com o código ${digest}` : ""}.</p>
      <div className="flex items-center gap-3">
        <Button type="button" onClick={() => retry()}>Tentar de novo</Button>
        <Link href="/dashboard" className="text-sm text-primary hover:underline">Voltar ao Dashboard</Link>
      </div>
    </div>
  );
}
