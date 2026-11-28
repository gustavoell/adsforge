"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Check, ChevronLeft, ChevronRight, Copy, Download, Film, FunnelX, Image as ImageIcon, Images, LayoutGrid, List, Maximize2, Pencil, Search, Upload, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { paginate } from "@/lib/bulk/wizard";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";
import { Uploader } from "../../midia/uploader";
import type { MediaOpt, StepProps } from "../types";
import { DriveLogo } from "@/components/app/drive-logo";
import { field } from "./ui";
import { Visualizador } from "./visualizador";
import { Select } from "@/components/app/select";

const SIZES = [20, 50, 100, 0]; // 0 = Todos
const MiB = 1024 * 1024;
// formatos da referência: lista "0.16 MB"; grade "163.0 KB" / "3.6 MB" com a proporção "1:1"
const mb = (b: number) => `${(b / MiB).toFixed(2)} MB`;
const kbOuMb = (b: number) => (b < MiB ? `${(b / 1024).toFixed(1)} KB` : `${(b / MiB).toFixed(1)} MB`);
const mdc = (a: number, b: number): number => (b ? mdc(b, a % b) : a);
const proporcao = (w: number, h: number) => { const d = mdc(w, h); return w / d <= 50 && h / d <= 50 ? `${w / d}:${h / d}` : `${(w / h).toFixed(2)}:1`; };
const vazio = "flex flex-col items-center py-12 text-center";
const circulo = "flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground";
const acao = "pointer-events-none flex size-8 items-center justify-center rounded-[8px] bg-[#ea5153] text-white transition-colors hover:bg-[#ea5153]/80 group-hover:pointer-events-auto";

function Thumb({ m, className, contain }: { m: MediaOpt; className?: string; contain?: boolean }) {
  return (
    <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
      {m.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" className={cn("size-full", contain ? "object-contain" : "object-cover")} /> : m.kind === "video" ? <Film className="size-5" /> : <ImageIcon className="size-5" />}
    </div>
  );
}

// vista e filtros do passo: ficam no assistente, então voltar ao passo 1 mantém grade, busca, tipo e página
export type FiltrosCriativos = { view: "grid" | "list"; q: string; tipo: "" | "image" | "video"; pg: number; size: number };
export const FILTROS_PADRAO: FiltrosCriativos = { view: "list", q: "", tipo: "", pg: 0, size: 20 };

// caixa de seleção da referência (input nativo escondido para teclado/leitor de tela)
const caixa = (on: boolean, cls: string) => cn("flex shrink-0 items-center justify-center rounded-[4px] border-2 transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50", on && "border-primary bg-primary", cls);

export function Criativos({ cfg, set, lk, filtros, setFiltros }: StepProps & { filtros: FiltrosCriativos; setFiltros: (p: Partial<FiltrosCriativos>) => void }) {
  const sel = cfg.creatives ?? [];
  const { view, q, tipo, pg, size } = filtros;
  const setView = (view: FiltrosCriativos["view"]) => setFiltros({ view });
  const setPg = (pg: number) => setFiltros({ pg });
  const setSize = (size: number) => setFiltros({ size });
  const [ver, setVer] = useState<number | null>(null);
  const [detalhes, setDetalhes] = useState<MediaOpt | null>(null);
  const up = useRef<HTMLDivElement>(null);

  const apply = (creatives: string[]) => set({ creatives });
  const toggle = (id: string) => apply(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const filtered = lk.media.filter((m) => (!tipo || m.kind === tipo) && m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const per = size || Math.max(1, filtered.length);
  const page = paginate(filtered, pg, per);
  const vistas = filtered.filter((m) => m.thumb); // o visualizador só passa pelo que tem imagem
  const abrir = (m: MediaOpt) => setVer(vistas.indexOf(m));
  const limpar = () => setFiltros({ q: "", pg: 0 });
  const copiar = (m: MediaOpt) => { if (m.thumb) void copyText(m.thumb, "URL copiada!"); };
  // um Uploader só (dois receberiam o mesmo arquivo solto na tela): os botões do estado vazio acionam os da barra
  const acionar = (texto: string) => [...(up.current?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.includes(texto))?.click();

  // com seleção, os botões descem para a linha de baixo e o título ganha o contador vermelho + "Remover seleção" (como na referência)
  const tools = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-[8px] border border-border bg-muted/30">
        <button type="button" aria-label="Ver em grade" aria-pressed={view === "grid"} onClick={() => setView("grid")} className={cn("flex h-8 w-9 items-center justify-center rounded-l-[8px] transition-colors hover:bg-accent/50", view === "grid" ? "bg-primary text-white" : "text-muted-foreground")}><LayoutGrid className="size-4" /></button>
        <button type="button" aria-label="Ver em lista" aria-pressed={view === "list"} onClick={() => setView("list")} className={cn("flex h-8 w-9 items-center justify-center rounded-r-[8px] transition-colors hover:bg-accent/50", view === "list" ? "bg-primary text-white" : "text-muted-foreground")}><List className="size-4" /></button>
      </div>
      <div ref={up} className="contents">
        <Uploader pasta={null} uploadLabel="Fazer Upload" uploadClassName="h-8 px-2.5 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-md shadow-fuchsia-500/30 transition-all hover:-translate-y-px hover:from-violet-600 hover:to-fuchsia-600 hover:shadow-fuchsia-500/50" />
      </div>
    </div>
  );

  const titulo = (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="flex items-center gap-2 text-base font-semibold leading-6"><ImageIcon className="size-5" />Selecione os criativos</h2>
      {sel.length > 0 && (
        <>
          <span aria-label={`${sel.length} selecionados`} className="inline-flex h-[22px] min-w-[23px] items-center justify-center rounded-full bg-[#ea5153] px-2 text-xs font-medium tabular-nums text-white">{sel.length}</span>
          <button type="button" onClick={() => apply([])} className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-normal text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"><X className="size-3.5" />Remover seleção</button>
        </>
      )}
    </div>
  );

  const semResultado = q.trim() ? (
    <div className={vazio}>
      <span className={circulo}><Search className="size-8" /></span>
      <h3 className="mt-4 text-lg font-semibold">Nenhum resultado encontrado</h3>
      <p className="mt-1 text-base text-muted-foreground">Nenhum criativo corresponde a &quot;{q}&quot;</p>
      <Button type="button" variant="outline" className="mt-4" onClick={limpar}><X />Limpar busca</Button>
    </div>
  ) : (
    <div className={vazio}>
      <span className={circulo}><FunnelX className="size-8" /></span>
      <h3 className="mt-4 text-lg font-semibold">Nenhum criativo pronto aqui</h3>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Button type="button" variant="outline" className="px-4" onClick={() => setFiltros({ tipo: "", pg: 0 })}>Ver todas as mídias</Button>
        <Button type="button" variant="outline" onClick={() => acionar("Google Drive")}><DriveLogo className="mr-2 size-4" />Google Drive</Button>
        <Button type="button" onClick={() => acionar("Fazer Upload")}><Upload className="mr-2" />Fazer Upload</Button>
      </div>
    </div>
  );
  // biblioteca vazia: o cartão continua igual e o aviso entra no lugar da lista
  const bibliotecaVazia = (
    <div className="flex flex-col items-center py-16 text-center">
      <span className={circulo}><Images className="size-8" /></span>
      <h3 className="mt-4 mb-2 text-lg font-semibold">Nenhum criativo disponível</h3>
      <p className="mb-4 text-muted-foreground">Faça o upload de imagens ou vídeos para começar.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button type="button" size="lg" variant="outline" onClick={() => acionar("Google Drive")}><DriveLogo className="mr-2 size-5" />Google Drive</Button>
        <Button type="button" size="lg" onClick={() => acionar("Fazer Upload")}><Upload className="mr-2 size-5" />Fazer Upload</Button>
        <Link href="/midia" className={buttonVariants({ variant: "outline", size: "lg" })}>Ir para Biblioteca</Link>
      </div>
    </div>
  );

  return (
    <section className="rounded-[14px] border border-border bg-card px-6 pb-3 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">{titulo}{!sel.length && tools}</div>
      {sel.length > 0 && <div className="mt-4 flex justify-end">{tools}</div>}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setFiltros({ q: e.target.value, pg: 0 })} placeholder="Buscar criativos por nome..." aria-label="Buscar criativos" className={cn(field, "w-full pl-10 pr-10")} />
          {q && <button type="button" aria-label="Limpar busca" onClick={limpar} className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"><X className="size-4" /></button>}
        </div>
        <Select aria-label="Tipo" value={tipo} onChange={(e) => setFiltros({ tipo: e.target.value as typeof tipo, pg: 0 })} className={cn(field, "w-[130px]")}>
          <option value="">Todos</option><option value="image">Imagens</option><option value="video">Vídeos</option>
        </Select>
      </div>

      <div className="mt-4">
        {lk.media.length === 0 ? bibliotecaVazia : filtered.length === 0 ? semResultado : view === "grid" ? (
          // grade: clicar no cartão marca; no hover a imagem escurece e mostra 4 ações (tela cheia, detalhes, copiar URL, baixar)
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {page.rows.map((m) => {
              const on = sel.includes(m.id);
              const Tipo = m.kind === "video" ? Film : ImageIcon;
              return (
                <li key={m.id} onClick={() => toggle(m.id)} className={cn("group cursor-pointer overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:ring-2 hover:ring-primary/50", on && "bg-primary/5 ring-2 ring-primary")}>
                  <div className="relative aspect-square">
                    <Thumb m={m} contain className="size-full" />
                    {m.thumb && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-[opacity,background-color] duration-150 focus-within:bg-black/40 focus-within:opacity-100 group-hover:bg-black/40 group-hover:opacity-100">
                        <div className="grid grid-cols-2 gap-1.5">
                          {([[Maximize2, "Ver em tela cheia", () => abrir(m)], [Pencil, "Editar detalhes", () => setDetalhes(m)], [Copy, "Copiar URL", () => copiar(m)]] as const).map(([Icone, t, fn]) => (
                            <button key={t} type="button" title={t} aria-label={`${t}: ${m.name}`} onClick={(e) => { e.stopPropagation(); fn(); }} className={acao}><Icone className="size-4" /></button>
                          ))}
                          <a href={m.thumb} download={m.name} title="Download" aria-label={`Download: ${m.name}`} onClick={(e) => e.stopPropagation()} className={acao}><Download className="size-4" /></a>
                        </div>
                      </div>
                    )}
                    <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white"><Tipo className="size-3" />{m.kind === "video" ? "Vídeo" : "Imagem"}</span>
                    <input type="checkbox" checked={on} onChange={() => toggle(m.id)} onClick={(e) => e.stopPropagation()} aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} className="peer sr-only" />
                    <span aria-hidden className={caixa(on, cn("absolute right-2 top-2 size-6", !on && "border-gray-600 bg-black/60"))}>{on && <Check className="size-4 text-white" strokeWidth={3} />}</span>
                  </div>
                  <div className="p-3">
                    <p className="truncate text-sm font-medium" title={m.name}>{m.name}</p>
                    <p className="text-xs text-muted-foreground">{[m.sizeBytes ? kbOuMb(m.sizeBytes) : null, m.width && m.height ? proporcao(m.width, m.height) : null].filter(Boolean).join(" • ")}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          // lista: um bloco só com divisórias; clicar na linha marca, clicar na miniatura abre o visualizador
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {page.rows.map((m) => {
              const on = sel.includes(m.id);
              const Tipo = m.kind === "video" ? Film : ImageIcon;
              return (
                <li key={m.id} onClick={() => toggle(m.id)} className={cn("relative flex cursor-pointer items-center gap-4 p-4 transition-colors duration-150 hover:bg-muted/50", on && "bg-primary/5")}>
                  <input type="checkbox" checked={on} onChange={() => toggle(m.id)} onClick={(e) => e.stopPropagation()} aria-label={`Selecionar ${m.name}`} className="peer sr-only" />
                  <span aria-hidden className={caixa(on, cn("size-5", !on && "border-muted-foreground/30 hover:border-primary/50"))}>{on && <Check className="size-3.5 text-white" strokeWidth={3} />}</span>
                  {m.thumb
                    ? <button type="button" aria-label={`Ver ${m.name} em tela cheia`} onClick={(e) => { e.stopPropagation(); abrir(m); }} className="shrink-0 overflow-hidden rounded-lg"><Thumb m={m} className="size-12" /></button>
                    : <Thumb m={m} className="size-12 shrink-0 overflow-hidden rounded-lg" />}
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-base font-medium">{m.name}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Tipo className="size-3" />{m.kind === "video" ? "Vídeo" : "Imagem"}</span>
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

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
        <span className="tabular-nums">Mostrando {filtered.length ? page.page * per + 1 : 0}-{Math.min((page.page + 1) * per, filtered.length)} de {filtered.length}</span>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2">Exibir:
            <Select aria-label="Itens por página" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPg(0); }} className={cn(field, "h-8 w-20")}>{SIZES.map((n) => <option key={n} value={n}>{n || "Todos"}</option>)}</Select>
          </label>
          <div className="flex items-center gap-2">
            <Button type="button" size="icon" variant="outline" className="size-8" aria-label="Anterior" disabled={page.page === 0} onClick={() => setPg(page.page - 1)}><ChevronLeft className="size-4" /></Button>
            <span className="min-w-[60px] text-center tabular-nums">{page.page + 1} de {filtered.length ? page.pages : 0}</span>
            <Button type="button" size="icon" variant="outline" className="size-8" aria-label="Próxima" disabled={page.page >= page.pages - 1} onClick={() => setPg(page.page + 1)}><ChevronRight className="size-4" /></Button>
          </div>
        </div>
      </div>

      <Visualizador items={vistas} index={ver} onIndex={setVer} onClose={() => setVer(null)} />

      {/* "Editar detalhes" da referência: só leitura (nome, tipo, tamanho, dimensões, proporção) */}
      <Dialog.Root open={!!detalhes} onOpenChange={(o) => !o && setDetalhes(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 grid max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {detalhes && (
              <>
                <Dialog.Title className="pr-6 text-lg font-semibold leading-none break-words">{detalhes.name}</Dialog.Title>
                {detalhes.thumb && <div className="flex max-h-80 justify-center overflow-hidden rounded-[10px] bg-muted">{/* eslint-disable-line @next/next/no-img-element */}<img src={detalhes.thumb} alt={detalhes.name} className="max-h-80 object-contain" /></div>}
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {([["Tipo", detalhes.kind === "video" ? "Vídeo" : "Imagem"], ["Tamanho", detalhes.sizeBytes ? kbOuMb(detalhes.sizeBytes) : "—"], ["Dimensões", detalhes.width && detalhes.height ? `${detalhes.width} × ${detalhes.height}` : "—"], ["Proporção", detalhes.width && detalhes.height ? proporcao(detalhes.width, detalhes.height) : "—"]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>
                  ))}
                </dl>
              </>
            )}
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
