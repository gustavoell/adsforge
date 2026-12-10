"use client";
import { Film } from "lucide-react";
import { IconCheck, IconCopy, IconDownload, IconPhoto } from "@/components/icons/tabler";
import { IconEdit } from "@/components/icons/tabler-media";
import { IconMaximize } from "@/components/icons/tabler-media-create";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";
import type { MediaOpt } from "../criar-campanha/types";

const MiB = 1024 * 1024;
// the reference's formats: list "0.16 MB"; grid and details "163.0 KB" / "3.6 MB" with the "1:1" aspect ratio
export const mb = (b: number) => `${(b / MiB).toFixed(2)} MB`;
export const kbOrMb = (b: number) => (b < MiB ? `${(b / 1024).toFixed(1)} KB` : `${(b / MiB).toFixed(1)} MB`);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export const aspectRatio = (w: number, h: number) => { const d = gcd(w, h); return w / d <= 50 && h / d <= 50 ? `${w / d}:${h / d}` : `${(w / h).toFixed(2)}:1`; };

const focusRing = "cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
// backgrounds switch instantly (only color and ring transition), as in the reference
const actionClass = `flex size-8 items-center justify-center rounded-[8px] bg-destructive text-white transition-[color,box-shadow] hover:bg-destructive/80 ${focusRing}`;
// the signed URL is on another domain: Chrome ignores the download attribute, so Storage sends the attachment (Content-Disposition) via the parameter
export const downloadUrl = (link: string, name: string) => `${link}${link.includes("?") ? "&" : "?"}download=${encodeURIComponent(name)}`;
// the reference's checkbox (native input hidden for keyboard/screen reader); focus styling comes from each view
export const checkbox = (on: boolean, cls: string) => cn("flex shrink-0 items-center justify-center rounded-[4px] border-2 transition-all", on && "border-primary bg-primary", cls);

type Props = {
  m: MediaOpt; on: boolean;
  url?: string | null; // link for Copiar URL / Download (Library: also the video one); default = thumbnail
  toggle?: (shift: boolean) => void; // without it (read-only) the card has no checkbox and does not select on click
  onView: () => void; onDetails: () => void;
  footer?: React.ReactNode; // footer actions (Library: rename, delete)
  extra?: React.ReactNode; // over the image (Library: "Enviando…" / "Erro")
} & Omit<React.LiHTMLAttributes<HTMLLIElement>, "onClick">;

// the reference's grid card (Library and wizard step 1): clicking selects; on hover the image darkens and shows 4 actions
export function MediaCard({ m, on, url, toggle, onView, onDetails, footer, extra, className, ...li }: Props) {
  const KindIcon = m.kind === "video" ? Film : IconPhoto;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const link = url ?? m.thumb;
  return (
    <li {...li} onClick={(e) => toggle?.(e.shiftKey)} className={cn("group cursor-pointer overflow-hidden rounded-xl border border-border bg-card transition-all hover:ring-2 hover:ring-primary/50", on && "bg-primary/5 ring-2 ring-primary", className)}>
      <div className="relative aspect-square">
        {/* as in the reference: Tab stops on the image (select/deselect), then on the checkbox and then on the 4 actions */}
        {toggle && <button type="button" aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} onClick={(e) => { stop(e); toggle(e.shiftKey); }} className="absolute inset-0 z-[1] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" />}
        <div className="flex size-full items-center justify-center bg-muted text-muted-foreground">
          {m.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" draggable={false} className="pointer-events-none size-full select-none object-contain" /> : <KindIcon className="size-5" />}
        </div>
        {toggle && (
          <>
            <input type="checkbox" checked={on} onChange={() => {}} onClick={(e) => { stop(e); toggle(e.shiftKey); }} aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} className="peer sr-only" />
            <span aria-hidden title={on ? "Desmarcar" : "Selecionar"} className={checkbox(on, cn("absolute right-2 top-2 z-[3] size-6 peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-primary", !on && "border-gray-600 bg-black/60 hover:border-primary/70"))}>{on && <IconCheck className="size-4 text-white" />}</span>
          </>
        )}
        {link && (
          // the reference only lights up on hover; here also on keyboard focus on an action, otherwise the focused button would be invisible.
          // z-[2]: even when invisible (no hover, on touch) it sits above the transparent button, so actions and the gap do not select
          <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/0 opacity-0 transition-[opacity,background-color] duration-150 group-hover:bg-black/40 group-hover:opacity-100 has-[:focus-visible]:bg-black/40 has-[:focus-visible]:opacity-100">
            {/* the gap between actions does not select the creative, as in the reference */}
            <div onClick={stop} className="pointer-events-auto z-[3] grid grid-cols-2 gap-1.5">
              {([[IconMaximize, "Ver em tela cheia", onView], [IconEdit, "Editar detalhes", onDetails], [IconCopy, "Copiar URL", () => void copyText(link, "URL copiada!")]] as const).map(([ActionIcon, t, fn]) => (
                <button key={t} type="button" title={t} aria-label={`${t}: ${m.name}`} onClick={(e) => { stop(e); fn(); }} className={actionClass}><ActionIcon className="size-4" /></button>
              ))}
              <a href={downloadUrl(link, m.name)} download={m.name} title="Download" aria-label={`Download: ${m.name}`} onClick={stop} className={actionClass}><IconDownload className="size-4" /></a>
            </div>
          </div>
        )}
        <span className="pointer-events-none absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white"><KindIcon className="mr-1 size-3" />{m.kind === "video" ? "Vídeo" : "Imagem"}</span>
        {extra}
      </div>
      <div className="flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={m.name}>{m.name}</p>
          <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            {m.sizeBytes ? <span>{kbOrMb(m.sizeBytes)}</span> : null}
            {m.sizeBytes && m.width && m.height ? <span>•</span> : null}
            {m.width && m.height ? <span>{aspectRatio(m.width, m.height)}</span> : null}
          </p>
        </div>
        {footer && <div onClick={stop} className="flex shrink-0 items-center">{footer}</div>}
      </div>
    </li>
  );
}
