"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Film } from "lucide-react";
import { useState } from "react";
import { IconChevronLeft, IconChevronRight, IconPhoto, IconX, IconZoomIn, IconZoomOut } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import type { MediaOpt } from "../types";

// the reference's zoom: 50% steps, from 50% to 300%
const STEP = 50, MIN = 50, MAX = 300;
// color and shadow transition only, like the reference: the hover background appears instantly
const ctl = "flex size-9 cursor-pointer items-center justify-center rounded-md text-white transition-[color,box-shadow] hover:bg-accent/50 disabled:pointer-events-none disabled:opacity-50";
const arrow = "absolute top-1/2 z-10 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-transparent text-white transition-[color,box-shadow] hover:bg-accent/50";

// the reference's fullscreen viewer: ← → navigates, + − zoom, Esc or clicking the background closes; opens and closes without animation; doesn't select the creative
export function Viewer({ items, index, onIndex, onClose }: { items: MediaOpt[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  const [zoom, setZoom] = useState(100);
  const open = index !== null && index >= 0 && items.length > 0;
  const i = open ? Math.min(index, items.length - 1) : -1;
  const m = items[i] as MediaOpt | undefined;
  const KindIcon = m?.kind === "video" ? Film : IconPhoto;
  const many = items.length > 1;
  const go = (d: number) => { onIndex((i + d + items.length) % items.length); setZoom(100); };
  const z = (d: number) => setZoom((v) => Math.min(MAX, Math.max(MIN, v + d)));
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft" && many) go(-1);
    else if (e.key === "ArrowRight" && many) go(1);
    else if (e.key === "+" || e.key === "=") z(STEP);
    else if (e.key === "-") z(-STEP);
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) { onClose(); setZoom(100); } }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/95 backdrop-blur-sm" />
        <Dialog.Popup onKeyDown={onKey} className="fixed inset-0 z-50 text-white outline-none">
          {m && (
            <>
              {/* top and bottom bars over the image: it stays centered on screen, like the reference */}
              <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 bg-gradient-to-b from-black/60 to-transparent p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <KindIcon className="size-5 shrink-0 text-white/80" />
                  <Dialog.Title className="max-w-[300px] truncate text-base font-medium">{m.name}</Dialog.Title>
                  {many && <span className="shrink-0 text-sm text-white/60">{i + 1} / {items.length}</span>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" aria-label="Diminuir zoom" title="Diminuir zoom" disabled={zoom <= MIN} onClick={() => z(-STEP)} className={ctl}><IconZoomOut className="size-5" /></button>
                  <span className="min-w-12 text-center text-sm tabular-nums text-white/80">{zoom}%</span>
                  <button type="button" aria-label="Aumentar zoom" title="Aumentar zoom" disabled={zoom >= MAX} onClick={() => z(STEP)} className={ctl}><IconZoomIn className="size-5" /></button>
                  <Dialog.Close aria-label="Fechar" title="Fechar" className={cn(ctl, "ml-1")}><IconX className="size-6" /></Dialog.Close>
                </div>
              </div>
              {/* clicking outside the image closes, like the reference */}
              <div className="absolute inset-0 flex items-center justify-center overflow-hidden p-2 sm:p-8 md:p-16" onClick={onClose}>
                {many && <button type="button" aria-label="Anterior" title="Anterior" onClick={(e) => { e.stopPropagation(); go(-1); }} className={cn(arrow, "left-4")}><IconChevronLeft className="size-8" /></button>}
                <div className="transition-transform duration-200 ease-out" style={{ transform: `scale(${zoom / 100})`, maxWidth: "100%", maxHeight: "100%" }}>
                  {m.thumb
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={m.thumb} alt={m.name} onClick={(e) => e.stopPropagation()} className="max-h-[80vh] max-w-full object-contain" />
                    : <KindIcon className="size-16 text-white/40" />}
                </div>
                {many && <button type="button" aria-label="Próximo" title="Próximo" onClick={(e) => { e.stopPropagation(); go(1); }} className={cn(arrow, "right-4")}><IconChevronRight className="size-8" /></button>}
                <p className="pointer-events-none absolute right-4 bottom-24 flex gap-4 text-xs text-white/40"><span>← → Navegar</span><span>+ - Zoom</span><span>ESC Fechar</span></p>
              </div>
              <div className="absolute inset-x-0 bottom-0 z-10 flex justify-center bg-gradient-to-t from-black/60 to-transparent p-4">
                {many && (
                  <div className="flex max-w-[70vw] gap-2 overflow-x-auto p-2">
                    {items.map((x, j) => (
                      <button key={x.id} type="button" aria-label={`Ver ${x.name}`} aria-current={j === i || undefined} onClick={() => { onIndex(j); setZoom(100); }}
                        className={cn("size-16 shrink-0 cursor-pointer overflow-hidden rounded-lg bg-foreground/5 transition-opacity", j === i ? "ring-2 ring-primary ring-offset-2 ring-offset-black" : "opacity-50 hover:opacity-80")}>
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
