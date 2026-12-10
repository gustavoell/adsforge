"use client";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { IconPhoto } from "@/components/icons/tabler";
import { IconVideo } from "@/components/icons/tabler-media";
import type { MediaOpt } from "../criar-campanha/types";
import { kbOrMb, aspectRatio } from "./media-card";

// "29 de novembro de 2026 às 15:31", as in the reference
const fmtLong = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long", timeStyle: "short" });
// the details "Tipo" is the MIME type, as in the reference; without it, the kind in Portuguese
const fileType = (m: MediaOpt) => m.mimeType || (m.kind === "video" ? "Vídeo" : "Imagem");

// the reference's Visualizar / Editar detalhes dialog, read-only: title with icon, "Enviado em", square up to 400px, divider and "Detalhes"
// in 2 columns with Uso (published ads using the media). `video` = URL to play the video; `uso` null = still loading.
// 50vw: center of the screen even with the reserved bar
export function MediaDetails({ m, video, uploadedAt: uploadedAt, usage: usage, onClose }: { m: MediaOpt | null; video?: string | null; uploadedAt?: string | null; usage?: number | null; onClose: () => void }) {
  return (
    <Dialog.Root open={!!m} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-[50vw] top-1/2 z-50 grid max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto overflow-x-hidden rounded-[14px] border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:gap-4 sm:p-6 [&>*]:min-w-0">
          {m && (
            <>
              <div className="flex flex-col gap-2 text-center sm:text-left">
                <Dialog.Title className="flex items-center gap-2 pr-6 text-lg leading-none font-semibold">{m.kind === "video" ? <IconVideo className="size-5 shrink-0" /> : <IconPhoto className="size-5 shrink-0" />}<span className="min-w-0 break-words">{m.name}</span></Dialog.Title>
                {uploadedAt && <Dialog.Description className="text-sm text-muted-foreground">Enviado em {fmtLong.format(new Date(uploadedAt))}</Dialog.Description>}
              </div>
              <div className="space-y-4">
                {m.kind === "video" && video
                  ? <video src={video} controls className="max-h-[400px] w-full rounded-lg bg-muted" />
                  : m.thumb && <div className="relative aspect-square max-h-[400px] overflow-hidden rounded-lg bg-muted">{/* eslint-disable-line @next/next/no-img-element */}<img src={m.thumb} alt={m.name} className="absolute inset-0 size-full object-contain" /></div>}
                <div role="none" className="h-px bg-border" />
                <div className="space-y-3">
                  <h4 className="text-sm font-medium">Detalhes</h4>
                  <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                    {([["Tipo", fileType(m)], ["Tamanho", m.sizeBytes ? kbOrMb(m.sizeBytes) : "—"], ["Dimensões", m.width && m.height ? `${m.width} × ${m.height}` : "—"], ["Proporção", m.width && m.height ? aspectRatio(m.width, m.height) : "—"], ["Uso", usage == null ? "…" : `${usage} ×`]] as const).map(([k, v]) => (
                      <div key={k} className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd className={k === "Tipo" ? "ml-2 truncate" : undefined}>{v}</dd></div>
                    ))}
                  </dl>
                </div>
              </div>
            </>
          )}
          <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"><X className="size-4" /></Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
