"use client"; // Next error boundaries must be client components

import { useEffect } from "react";
import { IconAlertTriangle } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";

// failure while rendering the screen, as in the reference; the real message stays in the server logs (the digest links the two)
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  // app chunk that failed to download (new deploy): the reference reloads the page once by itself.
  // Stores the time: if the error comes back right after reloading (within 10s), it doesn't loop; after that it may reload again.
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
          {/* full load, as in the reference: after an error the app state may be broken */}
          {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload to discard potentially corrupted state after an error */}
          <Button variant="outline" onClick={() => (window.location.href = "/dashboard")}>Ir para o dashboard</Button>
        </div>
      </div>
    </div>
  );
}
