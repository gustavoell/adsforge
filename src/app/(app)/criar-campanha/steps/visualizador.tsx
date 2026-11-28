"use client";
import { Dialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight, Film, Image as ImageIcon, X, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { MediaOpt } from "../types";

// zoom da referência: passos de 50%, de 50% a 300%
const PASSO = 50, MIN = 50, MAX = 300;
const ctl = "flex size-9 items-center justify-center rounded-md text-white transition-colors hover:bg-accent/50 disabled:pointer-events-none disabled:opacity-50";
const seta = "absolute top-1/2 z-10 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-transparent text-white transition-colors hover:bg-accent/50";

// visualizador em tela cheia da referência: ← → navega, + − zoom, Esc ou clique no fundo fecha; abre e fecha sem animação; não marca o criativo
export function Visualizador({ items, index, onIndex, onClose }: { items: MediaOpt[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  const [zoom, setZoom] = useState(100);
  const open = index !== null && index >= 0 && items.length > 0;
  const i = open ? Math.min(index, items.length - 1) : -1;
  const m = items[i] as MediaOpt | undefined;
  const Tipo = m?.kind === "video" ? Film : ImageIcon;
  const varios = items.length > 1;
  const ir = (d: number) => { onIndex((i + d + items.length) % items.length); setZoom(100); };
  const z = (d: number) => setZoom((v) => Math.min(MAX, Math.max(MIN, v + d)));
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" && varios) ir(-1);
    else if (e.key === "ArrowRight" && varios) ir(1);
    else if (e.key === "+" || e.key === "=") z(PASSO);
    else if (e.key === "-") z(-PASSO);
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) { onClose(); setZoom(100); } }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/95 backdrop-blur-sm" />
        <Dialog.Popup onKeyDown={onKey} className="fixed inset-0 z-50 flex flex-col text-white outline-none">
          {m && (
            <>
              <div className="flex items-center justify-between gap-4 bg-gradient-to-b from-black/60 to-transparent p-4">
                <div className="flex min-w-0 items-center gap-2">
                  <Tipo className="size-5 shrink-0 text-white/60" />
                  <Dialog.Title className="truncate text-base font-medium">{m.name}</Dialog.Title>
                  {varios && <span className="shrink-0 text-sm text-white/60">{i + 1} / {items.length}</span>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" aria-label="Diminuir zoom" disabled={zoom <= MIN} onClick={() => z(-PASSO)} className={ctl}><ZoomOut className="size-5" /></button>
                  <span className="min-w-12 text-center text-sm tabular-nums">{zoom}%</span>
                  <button type="button" aria-label="Aumentar zoom" disabled={zoom >= MAX} onClick={() => z(PASSO)} className={ctl}><ZoomIn className="size-5" /></button>
                  <Dialog.Close aria-label="Fechar" className={ctl}><X className="size-6" /></Dialog.Close>
                </div>
              </div>
              {/* clicar fora da imagem fecha, como na referência */}
              <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden" onClick={onClose}>
                {varios && <button type="button" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); ir(-1); }} className={cn(seta, "left-4")}><ChevronLeft className="size-8" /></button>}
                <div className="transition-transform duration-200 ease-out" style={{ transform: `scale(${zoom / 100})` }}>
                  {m.thumb
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={m.thumb} alt={m.name} onClick={(e) => e.stopPropagation()} className="max-h-[80vh] max-w-[85vw] object-contain" />
                    : <Tipo className="size-16 text-white/40" />}
                </div>
                {varios && <button type="button" aria-label="Próximo" onClick={(e) => { e.stopPropagation(); ir(1); }} className={cn(seta, "right-4")}><ChevronRight className="size-8" /></button>}
                <p className="pointer-events-none absolute right-4 bottom-24 flex gap-3 text-xs text-white/40"><span>← → Navegar</span><span>+ - Zoom</span><span>ESC Fechar</span></p>
              </div>
              <div className="flex justify-center bg-gradient-to-t from-black/60 to-transparent p-4">
                {varios && (
                  <div className="flex max-w-[70vw] gap-2 overflow-x-auto p-2">
                    {items.map((x, j) => (
                      <button key={x.id} type="button" aria-label={`Ver ${x.name}`} aria-current={j === i || undefined} onClick={() => { onIndex(j); setZoom(100); }}
                        className={cn("size-16 shrink-0 overflow-hidden rounded-lg bg-white/5 transition-opacity", j === i ? "ring-2 ring-primary ring-offset-2 ring-offset-black" : "opacity-50 hover:opacity-80")}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {x.thumb && <img src={x.thumb} alt="" className="size-full object-cover" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
