"use client";
import { Check, Film, Images, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconChevronLeft, IconChevronRight, IconLayoutGrid, IconList, IconPhoto, IconSearch, IconUpload, IconX } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { paginate } from "@/lib/bulk/wizard";
import { cn } from "@/lib/utils";
import { getMediaDetails } from "../../midia/actions";
import { checkbox, MediaCard, mb } from "../../midia/media-card";
import { MediaDetails } from "../../midia/media-details";
import { Uploader } from "../../midia/uploader";
import type { MediaOpt, StepProps } from "../types";
import { DriveLogo } from "@/components/app/drive-logo";
import { field } from "./ui";
import { Viewer } from "./viewer";
import { Select } from "@/components/app/select";

const SIZES = [20, 50, 100, 0]; // 0 = All
const emptyClass = "flex flex-col items-center py-12 text-center";
const circleClass = "flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground";
const focusRing = "cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
// the reference's tabler icon that lucide draws differently (filter-off with the crossed-out funnel)
const svg = { "aria-hidden": true, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const FilterOff = ({ className }: { className?: string }) => <svg {...svg} className={className}><path d="M8 4h12v2.172a2 2 0 0 1 -.586 1.414l-3.914 3.914m-.5 3.5v4l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227" /><path d="M3 3l18 18" /></svg>;
// the list shows the name without the media extension (like the reference); grid, title and viewer keep it
const stripExt = (n: string) => n.replace(/(.)\.(mp4|mov|webm|jpe?g|png|gif|webp)$/i, "$1");

function Thumb({ m, className }: { m: MediaOpt; className?: string }) {
  return (
    <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
      {m.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" className="size-full object-cover" /> : m.kind === "video" ? <Film className="size-5" /> : <IconPhoto className="size-5" />}
    </div>
  );
}

// the step's view and filters: they live in the wizard, so going back to step 1 keeps grid, search, type and page
export type CreativeFilters = { view: "grid" | "list"; q: string; type: "" | "image" | "video"; page: number; size: number };
export const DEFAULT_CREATIVE_FILTERS: CreativeFilters = { view: "list", q: "", type: "", page: 0, size: 20 };


export function Creatives({ cfg, set, lk, filters, setFilters }: StepProps & { filters: CreativeFilters; setFilters: (p: Partial<CreativeFilters>) => void }) {
  const sel = cfg.creatives ?? [];
  const { view, q, type: typeFilter, page: pg, size } = filters;
  const setView = (view: CreativeFilters["view"]) => setFilters({ view });
  const setPg = (pg: number) => setFilters({ page: pg });
  const setSize = (size: number) => setFilters({ size });
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [details, setDetails] = useState<MediaOpt | null>(null);
  const [info, setInfo] = useState<{ id: string; uploadedAt: string | null; usage: number } | null>(null); // "Enviado em" and "Uso", fetched on open
  const openDetails = (m: MediaOpt) => { setDetails(m); void getMediaDetails(m.id).then((r) => setInfo({ id: m.id, ...r })).catch(() => {}); };
  const currentInfo = info && info.id === details?.id ? info : null;
  const up = useRef<HTMLDivElement>(null);
  // the list follows the search 300 ms after the last keystroke (or the X), like the reference; the field shows the text immediately.
  // There the search goes to the server and the list fades ~450 ms before switching: here the filter is local, so the fade imitates that round trip
  const [pendingQ, setPendingQ] = useState(q);
  const [qq, setQq] = useState(q);
  useEffect(() => { const t = setTimeout(() => setPendingQ(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { const t = setTimeout(() => setQq(pendingQ), 450); return () => clearTimeout(t); }, [pendingQ]);
  const searching = pendingQ !== qq;

  const apply = (creatives: string[]) => set({ creatives });
  const toggle = (id: string) => apply(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const filtered = lk.media.filter((m) => (!typeFilter || m.kind === typeFilter) && m.name.toLowerCase().includes(qq.trim().toLowerCase()));
  const per = size || Math.max(1, filtered.length);
  const page = paginate(filtered, pg, per);
  const viewable = filtered.filter((m) => m.thumb); // the viewer only goes through what has an image
  const openViewer = (m: MediaOpt) => setViewerIndex(viewable.indexOf(m));
  const clearSearch = () => setFilters({ q: "", page: 0 });
  // a single Uploader (two would receive the same file dropped on the screen): the empty state's buttons trigger the bar's
  const clickUploader = (text: string) => [...(up.current?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.includes(text))?.click();

  // grid/list + Drive + Upload always stay on the title row; with a selection the title gets the red counter + "Remover seleção" (like the reference)
  const viewBtn = (v: CreativeFilters["view"]) => cn("flex h-8 w-9 items-center justify-center transition-[color,box-shadow] hover:bg-accent/50", focusRing, view === v && "bg-primary text-white hover:bg-primary/90");
  const tools = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-[8px] border border-border bg-muted/30">
        <button type="button" aria-label="Ver em grade" aria-pressed={view === "grid"} onClick={() => setView("grid")} className={cn(viewBtn("grid"), "rounded-l-[8px]")}><IconLayoutGrid className="size-4" /></button>
        <button type="button" aria-label="Ver em lista" aria-pressed={view === "list"} onClick={() => setView("list")} className={cn(viewBtn("list"), "rounded-r-[8px]")}><IconList className="size-4" /></button>
      </div>
      <div ref={up} className="contents">
        <Uploader folder={null} uploadLabel="Fazer Upload" uploadClassName="h-8 border-0 px-2.5 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-md shadow-fuchsia-500/30 transition-all hover:-translate-y-px hover:from-violet-600 hover:to-fuchsia-600 hover:shadow-fuchsia-500/50" />
      </div>
    </div>
  );

  const title = (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="flex items-center gap-2 text-base font-semibold leading-6"><IconPhoto className="size-5" />Selecione os criativos</h2>
      {sel.length > 0 && (
        <>
          <span aria-label={`${sel.length} selecionados`} className="ml-1 inline-flex h-[22px] min-w-[23px] items-center justify-center rounded-full bg-destructive px-2 text-xs font-medium tabular-nums text-white">{sel.length}</span>
          <button type="button" onClick={() => apply([])} className={cn("inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-normal text-muted-foreground transition-[color,box-shadow] hover:bg-accent/50 hover:text-foreground", focusRing)}><IconX className="size-3.5" />Remover seleção</button>
        </>
      )}
    </div>
  );

  const noResults = qq.trim() ? (
    <div className={emptyClass}>
      <span className={circleClass}><IconSearch className="size-8" /></span>
      <h3 className="mt-4 text-lg font-semibold">Nenhum resultado encontrado</h3>
      <p className="mt-2 text-base text-muted-foreground">Nenhum criativo corresponde a &quot;{qq}&quot;</p>
      <Button type="button" variant="outline" className="mt-4 gap-2" onClick={clearSearch}><X className="mr-2" />Limpar busca</Button>
    </div>
  ) : (
    <div className={emptyClass}>
      <span className={circleClass}><FilterOff className="size-8" /></span>
      <h3 className="mt-4 text-lg font-semibold">Nenhum criativo pronto aqui</h3>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Button type="button" variant="outline" className="px-4" onClick={() => setFilters({ type: "", page: 0 })}>Ver todas as mídias</Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => clickUploader("Google Drive")}><DriveLogo className="mr-2 size-4" />Google Drive</Button>
        <Button type="button" className="gap-2 border-0" onClick={() => clickUploader("Fazer Upload")}><IconUpload className="mr-2" />Fazer Upload</Button>
      </div>
    </div>
  );
  // empty library: the card stays the same and the notice takes the list's place
  const emptyLibrary = (
    <div className="flex flex-col items-center py-16 text-center">
      <span className={circleClass}><Images className="size-8" /></span>
      <h3 className="mt-4 mb-2 text-lg font-semibold">Nenhum criativo disponível</h3>
      <p className="mb-4 text-muted-foreground">Faça o upload de imagens ou vídeos para começar.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button type="button" size="lg" variant="outline" onClick={() => clickUploader("Google Drive")}><DriveLogo className="mr-2 size-5" />Google Drive</Button>
        <Button type="button" size="lg" onClick={() => clickUploader("Fazer Upload")}><IconUpload className="mr-2 size-5" />Fazer Upload</Button>
        <Link href="/midia" className={buttonVariants({ variant: "outline", size: "lg" })}>Ir para Biblioteca</Link>
      </div>
    </div>
  );

  return (
    <section className="rounded-[14px] border border-border bg-card px-6 pb-3 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">{title}{tools}</div>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setFilters({ q: e.target.value, page: 0 })} placeholder="Buscar criativos por nome..." aria-label="Buscar criativos" className={cn(field, "w-full pl-10 pr-10")} />
          {q && <button type="button" aria-label="Limpar busca" onClick={clearSearch} className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"><X className="size-4" /></button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Tipo" value={typeFilter} onChange={(e) => setFilters({ type: e.target.value as typeof typeFilter, page: 0 })} className={cn(field, "w-[130px]")}>
            <option value="">Todos</option><option value="image">Imagens</option><option value="video">Vídeos</option>
          </Select>
        </div>
      </div>

      <div className={cn("mt-3 transition-opacity", searching && "pointer-events-none opacity-50")}>
        {lk.media.length === 0 ? emptyLibrary : filtered.length === 0 ? noResults : view === "grid" ? (
          // grid: clicking the card selects it; on hover the image darkens and shows 4 actions (fullscreen, details, copy URL, download)
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(150px,100%),1fr))] gap-2 sm:gap-3">
            {page.rows.map((m) => <MediaCard key={m.id} m={m} on={sel.includes(m.id)} toggle={() => toggle(m.id)} onView={() => openViewer(m)} onDetails={() => openDetails(m)} />)}
          </ul>
        ) : (
          // list: a single block with dividers; clicking the row selects it, clicking the thumbnail opens the viewer (no Tab stop, like the reference)
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {page.rows.map((m) => {
              const on = sel.includes(m.id);
              const KindIcon = m.kind === "video" ? Film : IconPhoto;
              return (
                <li key={m.id} onClick={() => toggle(m.id)} className={cn("relative flex cursor-pointer items-center gap-4 p-4 transition-colors duration-150 hover:bg-muted/50", on && "bg-primary/5")}>
                  <input type="checkbox" checked={on} onChange={() => toggle(m.id)} onClick={(e) => e.stopPropagation()} aria-label={`Selecionar ${m.name}`} className="peer sr-only" />
                  {/* focus = native outline (auto 1px, base ring/50 color), like the reference */}
                  <span aria-hidden className={checkbox(on, cn("size-5 peer-focus-visible:outline peer-focus-visible:[--tw-outline-style:auto]", !on && "border-muted-foreground/30 hover:border-primary/50"))}>{on && <Check className="size-3.5 text-white" />}</span>
                  {m.thumb
                    ? <div onClick={(e) => { e.stopPropagation(); openViewer(m); }} className="shrink-0 cursor-pointer overflow-hidden rounded-lg"><Thumb m={m} className="size-12" /></div>
                    : <Thumb m={m} className="size-12 shrink-0 overflow-hidden rounded-lg" />}
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-base font-medium">{stripExt(m.name)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><KindIcon className="size-3" />{m.kind === "video" ? "Vídeo" : "Imagem"}</span>
                      {m.width && m.height ? <span>{m.width} × {m.height}</span> : null}
                      {m.sizeBytes ? <span>{mb(m.sizeBytes)}</span> : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* in the reference the pagination divider touches the list (368px card with 2 items) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
        <span className="tabular-nums">Mostrando {filtered.length ? page.page * per + 1 : 0}-{Math.min((page.page + 1) * per, filtered.length)} de {filtered.length}</span>
        <div className="flex items-center gap-4">
          {/* "Exibir:" is loose text, like the reference (clicking it doesn't open the list) */}
          <div className="flex items-center gap-2">
            <span>Exibir:</span>
            <Select aria-label="Itens por página" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPg(0); }} className={cn(field, "h-8 w-20 text-foreground")}>{SIZES.map((n) => <option key={n} value={n}>{n || "Todos"}</option>)}</Select>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="icon" variant="outline" className="size-8 text-foreground" aria-label="Anterior" disabled={page.page === 0} onClick={() => setPg(page.page - 1)}><IconChevronLeft className="size-4" /></Button>
            <span className="min-w-[60px] text-center tabular-nums">{page.page + 1} de {filtered.length ? page.pages : 0}</span>
            <Button type="button" size="icon" variant="outline" className="size-8 text-foreground" aria-label="Próxima" disabled={page.page >= page.pages - 1} onClick={() => setPg(page.page + 1)}><IconChevronRight className="size-4" /></Button>
          </div>
        </div>
      </div>

      <Viewer items={viewable} index={viewerIndex} onIndex={setViewerIndex} onClose={() => setViewerIndex(null)} />

      {/* the reference's "Editar detalhes" (read-only), with "Enviado em" and "Uso" fetched on open */}
      <MediaDetails m={details} uploadedAt={currentInfo?.uploadedAt} usage={currentInfo ? currentInfo.usage : null} onClose={() => setDetails(null)} />
    </section>
  );
}
