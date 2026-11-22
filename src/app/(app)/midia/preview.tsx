"use client";
import { X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import type { Media } from "@/lib/db-types";

const fmtSize = (n: number | null) => (n == null ? "—" : n >= 1e9 ? `${(n / 1e9).toFixed(2).replace(".", ",")} GB` : `${(n / 1e6).toFixed(2).replace(".", ",")} MB`);

export function Preview({ m, url, onClose }: { m: Media; url: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={`Pré-visualização de ${m.name}`} className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-card shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/8 px-5 py-3">
          <h2 className="truncate text-base font-semibold" title={m.name}>{m.name}</h2>
          <Button variant="ghost" size="icon-sm" aria-label="Fechar" onClick={onClose} autoFocus><X /></Button>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black/40">
          {m.kind === "video"
            ? <video src={url} controls className="max-h-[70vh] w-full" />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={url} alt={m.name} className="max-h-[70vh] max-w-full object-contain" />}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-1 border-t border-white/8 px-5 py-3 text-sm">
          <div><dt className="inline text-muted-foreground">Tipo: </dt><dd className="inline">{m.kind === "video" ? "Vídeo" : "Imagem"}</dd></div>
          <div><dt className="inline text-muted-foreground">Dimensões: </dt><dd className="inline">{m.width && m.height ? `${m.width} × ${m.height}` : "—"}</dd></div>
          <div><dt className="inline text-muted-foreground">Tamanho: </dt><dd className="inline">{fmtSize(m.size_bytes)}</dd></div>
        </dl>
      </div>
    </div>,
    document.body,
  );
}
