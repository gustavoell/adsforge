"use client"; // limite de erro do Next precisa ser componente de cliente

import { useEffect } from "react";
import { IconAlertTriangle } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";

// falha ao montar a tela, como na referência; a mensagem real fica nos logs do servidor (o digest liga os dois)
export default function Erro({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  // pedaço do app que não baixou (deploy novo): a referência recarrega a página uma vez sozinha.
  // Guarda a hora: se o erro voltar logo após recarregar (até 10s), não entra em laço; depois disso pode recarregar de novo.
  useEffect(() => {
    if (!(error instanceof Error) || error.name !== "ChunkLoadError") return;
    if (Date.now() - Number(sessionStorage.getItem("erro-recarregou") ?? 0) < 10_000) return;
    sessionStorage.setItem("erro-recarregou", String(Date.now()));
    window.location.reload();
  }, [error]);
  return (
    <div role="alert" className="flex flex-1 items-center justify-center py-20 text-center">
      <div className="flex flex-col items-center">
        <IconAlertTriangle className="mx-auto mb-4 size-12 text-[#fbbf24]" />
        <h2 className="mb-2 text-xl font-semibold">Algo deu errado</h2>
        <p className="mb-6 max-w-md text-sm text-muted-foreground">Não conseguimos carregar esta página. Tente novamente ou entre em contato com o suporte se o problema continuar.</p>
        {digest && <p className="-mt-4 mb-6 text-xs text-muted-foreground">Código do erro: {digest}</p>}
        <div className="flex gap-3">
          <Button onClick={() => retry()}>Tentar novamente</Button>
          {/* carga completa, como na referência: depois de um erro o estado do app pode estar quebrado */}
          {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa para descartar estado potencialmente corrompido após erro */}
          <Button variant="outline" onClick={() => (window.location.href = "/dashboard")}>Ir para o dashboard</Button>
        </div>
      </div>
    </div>
  );
}
