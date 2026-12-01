"use client";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { IconPhoto } from "@/components/icons/tabler";
import { IconVideo } from "@/components/icons/tabler-midia";
import type { MediaOpt } from "../criar-campanha/types";
import { kbOuMb, proporcao } from "./cartao-midia";

// "29 de novembro de 2026 às 15:31", como na referência
const fmtLongo = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long", timeStyle: "short" });
// "Tipo" dos detalhes é o MIME, como na referência; sem ele, o tipo em português
const tipoArquivo = (m: MediaOpt) => m.mimeType || (m.kind === "video" ? "Vídeo" : "Imagem");

// janela Visualizar / Editar detalhes da referência, só leitura: título com ícone, "Enviado em", quadrado de até 400px, divisória e "Detalhes"
// em 2 colunas com o Uso (anúncios publicados com a mídia). `video` = URL para tocar o vídeo; `uso` null = ainda carregando.
// 50vw: centro da tela mesmo com a barra reservada
export function DetalhesMidia({ m, video, enviadoEm, uso, onClose }: { m: MediaOpt | null; video?: string | null; enviadoEm?: string | null; uso?: number | null; onClose: () => void }) {
  return (
    <Dialog.Root open={!!m} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed left-[50vw] top-1/2 z-50 grid max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto overflow-x-hidden rounded-[14px] border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 sm:gap-4 sm:p-6 [&>*]:min-w-0">
          {m && (
            <>
              <div className="flex flex-col gap-2 text-center sm:text-left">
                <Dialog.Title className="flex items-center gap-2 pr-6 text-lg leading-none font-semibold">{m.kind === "video" ? <IconVideo className="size-5 shrink-0" /> : <IconPhoto className="size-5 shrink-0" />}<span className="min-w-0 break-words">{m.name}</span></Dialog.Title>
                {enviadoEm && <Dialog.Description className="text-sm text-muted-foreground">Enviado em {fmtLongo.format(new Date(enviadoEm))}</Dialog.Description>}
              </div>
              <div className="space-y-4">
                {m.kind === "video" && video
                  ? <video src={video} controls className="max-h-[400px] w-full rounded-lg bg-muted" />
                  : m.thumb && <div className="relative aspect-square max-h-[400px] overflow-hidden rounded-lg bg-muted">{/* eslint-disable-line @next/next/no-img-element */}<img src={m.thumb} alt={m.name} className="absolute inset-0 size-full object-contain" /></div>}
                <div role="none" className="h-px bg-border" />
                <div className="space-y-3">
                  <h4 className="text-sm font-medium">Detalhes</h4>
                  <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                    {([["Tipo", tipoArquivo(m)], ["Tamanho", m.sizeBytes ? kbOuMb(m.sizeBytes) : "—"], ["Dimensões", m.width && m.height ? `${m.width} × ${m.height}` : "—"], ["Proporção", m.width && m.height ? proporcao(m.width, m.height) : "—"], ["Uso", uso == null ? "…" : `${uso} ×`]] as const).map(([k, v]) => (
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
