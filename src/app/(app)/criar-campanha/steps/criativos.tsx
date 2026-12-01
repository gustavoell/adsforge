"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Check, Film, Images, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconCheck, IconChevronLeft, IconChevronRight, IconCopy, IconDownload, IconLayoutGrid, IconList, IconPhoto, IconSearch, IconUpload, IconX } from "@/components/icons/tabler";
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
const foco = "cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
// fundos trocam na hora (só cor e anel fazem transição), como na referência
const acao = `flex size-8 items-center justify-center rounded-[8px] bg-[#ea5153] text-white transition-[color,box-shadow] hover:bg-[#ea5153]/80 ${foco}`;
// ícones tabler da referência que o lucide desenha diferente (maximize com cantos, edit, filter-off com o funil cortado), como no stepper
const svg = { "aria-hidden": true, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Maximize = ({ className }: { className?: string }) => <svg {...svg} className={className}><path d="M4 8v-2a2 2 0 0 1 2 -2h2" /><path d="M4 16v2a2 2 0 0 0 2 2h2" /><path d="M16 4h2a2 2 0 0 1 2 2v2" /><path d="M16 20h2a2 2 0 0 0 2 -2v-2" /></svg>;
const Editar = ({ className }: { className?: string }) => <svg {...svg} className={className}><path d="M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1" /><path d="M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415" /><path d="M16 5l3 3" /></svg>;
const FiltroOff = ({ className }: { className?: string }) => <svg {...svg} className={className}><path d="M8 4h12v2.172a2 2 0 0 1 -.586 1.414l-3.914 3.914m-.5 3.5v4l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227" /><path d="M3 3l18 18" /></svg>;
// a lista mostra o nome sem a extensão de mídia (como na referência); grade, title e visualizador mantêm
const semExt = (n: string) => n.replace(/(.)\.(mp4|mov|webm|jpe?g|png|gif|webp)$/i, "$1");
// "Tipo" dos detalhes é o MIME, como na referência; sem ele, o tipo em português
const tipoArquivo = (m: MediaOpt) => m.mimeType || (m.kind === "video" ? "Vídeo" : "Imagem");

// grade: imagem inteira, sem arrastar nem receber o clique (o botão transparente por cima é que marca), como na referência
function Thumb({ m, className, grade }: { m: MediaOpt; className?: string; grade?: boolean }) {
  return (
    <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
      {m.thumb ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.thumb} alt={m.name} loading="lazy" draggable={grade ? false : undefined} className={cn("size-full", grade ? "pointer-events-none select-none object-contain" : "object-cover")} /> : m.kind === "video" ? <Film className="size-5" /> : <IconPhoto className="size-5" />}
    </div>
  );
}

// vista e filtros do passo: ficam no assistente, então voltar ao passo 1 mantém grade, busca, tipo e página
export type FiltrosCriativos = { view: "grid" | "list"; q: string; tipo: "" | "image" | "video"; pg: number; size: number };
export const FILTROS_PADRAO: FiltrosCriativos = { view: "list", q: "", tipo: "", pg: 0, size: 20 };

// caixa de seleção da referência (input nativo escondido para teclado/leitor de tela); o foco vem de cada vista
const caixa = (on: boolean, cls: string) => cn("flex shrink-0 items-center justify-center rounded-[4px] border-2 transition-all", on && "border-primary bg-primary", cls);

export function Criativos({ cfg, set, lk, filtros, setFiltros }: StepProps & { filtros: FiltrosCriativos; setFiltros: (p: Partial<FiltrosCriativos>) => void }) {
  const sel = cfg.creatives ?? [];
  const { view, q, tipo, pg, size } = filtros;
  const setView = (view: FiltrosCriativos["view"]) => setFiltros({ view });
  const setPg = (pg: number) => setFiltros({ pg });
  const setSize = (size: number) => setFiltros({ size });
  const [ver, setVer] = useState<number | null>(null);
  const [detalhes, setDetalhes] = useState<MediaOpt | null>(null);
  const up = useRef<HTMLDivElement>(null);
  // a lista acompanha a busca 300 ms depois da última tecla (ou do X), como na referência; o campo mostra o texto na hora.
  // Lá a busca vai ao servidor e a lista esmaece ~450 ms antes de trocar: aqui o filtro é local, então o esmaecer imita essa ida
  const [pendente, setPendente] = useState(q);
  const [qq, setQq] = useState(q);
  useEffect(() => { const t = setTimeout(() => setPendente(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { const t = setTimeout(() => setQq(pendente), 450); return () => clearTimeout(t); }, [pendente]);
  const buscando = pendente !== qq;

  const apply = (creatives: string[]) => set({ creatives });
  const toggle = (id: string) => apply(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  const filtered = lk.media.filter((m) => (!tipo || m.kind === tipo) && m.name.toLowerCase().includes(qq.trim().toLowerCase()));
  const per = size || Math.max(1, filtered.length);
  const page = paginate(filtered, pg, per);
  const vistas = filtered.filter((m) => m.thumb); // o visualizador só passa pelo que tem imagem
  const abrir = (m: MediaOpt) => setVer(vistas.indexOf(m));
  const limpar = () => setFiltros({ q: "", pg: 0 });
  const copiar = (m: MediaOpt) => { if (m.thumb) void copyText(m.thumb, "URL copiada!"); };
  // um Uploader só (dois receberiam o mesmo arquivo solto na tela): os botões do estado vazio acionam os da barra
  const acionar = (texto: string) => [...(up.current?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.includes(texto))?.click();

  // grade/lista + Drive + Upload ficam sempre na linha do título; com seleção o título ganha o contador vermelho + "Remover seleção" (como na referência)
  const vista = (v: FiltrosCriativos["view"]) => cn("flex h-8 w-9 items-center justify-center transition-[color,box-shadow] hover:bg-accent/50", foco, view === v && "bg-primary text-white hover:bg-primary/90");
  const tools = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-[8px] border border-border bg-muted/30">
        <button type="button" aria-label="Ver em grade" aria-pressed={view === "grid"} onClick={() => setView("grid")} className={cn(vista("grid"), "rounded-l-[8px]")}><IconLayoutGrid className="size-4" /></button>
        <button type="button" aria-label="Ver em lista" aria-pressed={view === "list"} onClick={() => setView("list")} className={cn(vista("list"), "rounded-r-[8px]")}><IconList className="size-4" /></button>
      </div>
      <div ref={up} className="contents">
        <Uploader pasta={null} uploadLabel="Fazer Upload" uploadClassName="h-8 border-0 px-2.5 bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-md shadow-fuchsia-500/30 transition-all hover:-translate-y-px hover:from-violet-600 hover:to-fuchsia-600 hover:shadow-fuchsia-500/50" />
      </div>
    </div>
  );

  const titulo = (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="flex items-center gap-2 text-base font-semibold leading-6"><IconPhoto className="size-5" />Selecione os criativos</h2>
      {sel.length > 0 && (
        <>
          <span aria-label={`${sel.length} selecionados`} className="ml-1 inline-flex h-[22px] min-w-[23px] items-center justify-center rounded-full bg-[#ea5153] px-2 text-xs font-medium tabular-nums text-white">{sel.length}</span>
          <button type="button" onClick={() => apply([])} className={cn("inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-normal text-muted-foreground transition-[color,box-shadow] hover:bg-accent/50 hover:text-foreground", foco)}><IconX className="size-3.5" />Remover seleção</button>
        </>
      )}
    </div>
  );

  const semResultado = qq.trim() ? (
    <div className={vazio}>
      <span className={circulo}><IconSearch className="size-8" /></span>
      <h3 className="mt-4 text-lg font-semibold">Nenhum resultado encontrado</h3>
      <p className="mt-2 text-base text-muted-foreground">Nenhum criativo corresponde a &quot;{qq}&quot;</p>
      <Button type="button" variant="outline" className="mt-4 gap-2" onClick={limpar}><X className="mr-2" />Limpar busca</Button>
    </div>
  ) : (
    <div className={vazio}>
      <span className={circulo}><FiltroOff className="size-8" /></span>
      <h3 className="mt-4 text-lg font-semibold">Nenhum criativo pronto aqui</h3>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Button type="button" variant="outline" className="px-4" onClick={() => setFiltros({ tipo: "", pg: 0 })}>Ver todas as mídias</Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => acionar("Google Drive")}><DriveLogo className="mr-2 size-4" />Google Drive</Button>
        <Button type="button" className="gap-2 border-0" onClick={() => acionar("Fazer Upload")}><IconUpload className="mr-2" />Fazer Upload</Button>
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
        <Button type="button" size="lg" onClick={() => acionar("Fazer Upload")}><IconUpload className="mr-2 size-5" />Fazer Upload</Button>
        <Link href="/midia" className={buttonVariants({ variant: "outline", size: "lg" })}>Ir para Biblioteca</Link>
      </div>
    </div>
  );

  return (
    <section className="rounded-[14px] border border-border bg-card px-6 pb-3 pt-10 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">{titulo}{tools}</div>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setFiltros({ q: e.target.value, pg: 0 })} placeholder="Buscar criativos por nome..." aria-label="Buscar criativos" className={cn(field, "w-full pl-10 pr-10")} />
          {q && <button type="button" aria-label="Limpar busca" onClick={limpar} className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"><X className="size-4" /></button>}
        </div>
        <Select aria-label="Tipo" value={tipo} onChange={(e) => setFiltros({ tipo: e.target.value as typeof tipo, pg: 0 })} className={cn(field, "w-[130px]")}>
          <option value="">Todos</option><option value="image">Imagens</option><option value="video">Vídeos</option>
        </Select>
      </div>

      <div className={cn("mt-3 transition-opacity", buscando && "pointer-events-none opacity-50")}>
        {lk.media.length === 0 ? bibliotecaVazia : filtered.length === 0 ? semResultado : view === "grid" ? (
          // grade: clicar no cartão marca; no hover a imagem escurece e mostra 4 ações (tela cheia, detalhes, copiar URL, baixar)
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(150px,100%),1fr))] gap-2 sm:gap-3">
            {page.rows.map((m) => {
              const on = sel.includes(m.id);
              const Tipo = m.kind === "video" ? Film : IconPhoto;
              return (
                <li key={m.id} onClick={() => toggle(m.id)} className={cn("group cursor-pointer overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all hover:ring-2 hover:ring-primary/50", on && "bg-primary/5 ring-2 ring-primary")}>
                  <div className="relative aspect-square">
                    {/* como na referência: Tab para na imagem (marca/desmarca), depois na caixa e depois nas 4 ações */}
                    <button type="button" aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} onClick={(e) => { e.stopPropagation(); toggle(m.id); }} className="absolute inset-0 z-[1] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary" />
                    <Thumb m={m} grade className="size-full" />
                    <input type="checkbox" checked={on} onChange={() => toggle(m.id)} onClick={(e) => e.stopPropagation()} aria-label={`${on ? "Desmarcar" : "Selecionar"} ${m.name}`} className="peer sr-only" />
                    <span aria-hidden title={on ? "Desmarcar" : "Selecionar"} className={caixa(on, cn("absolute right-2 top-2 z-[3] size-6 peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-primary", !on && "border-gray-600 bg-black/60 hover:border-primary/70"))}>{on && <IconCheck className="size-4 text-white" />}</span>
                    {m.thumb && (
                      // a referência acende só no hover; aqui também com foco de teclado numa ação, senão o botão focado fica invisível.
                      // z-[2]: mesmo invisível (sem hover, no toque) fica acima do botão transparente, então ação e vão não marcam
                      <div className="pointer-events-none absolute inset-0 z-[2] flex items-center justify-center bg-black/0 opacity-0 transition-[opacity,background-color] duration-150 group-hover:bg-black/40 group-hover:opacity-100 has-[:focus-visible]:bg-black/40 has-[:focus-visible]:opacity-100">
                        {/* o vão entre as ações não marca o criativo, como na referência */}
                        <div onClick={(e) => e.stopPropagation()} className="pointer-events-auto z-[3] grid grid-cols-2 gap-1.5">
                          {([[Maximize, "Ver em tela cheia", () => abrir(m)], [Editar, "Editar detalhes", () => setDetalhes(m)], [IconCopy, "Copiar URL", () => copiar(m)]] as const).map(([Icone, t, fn]) => (
                            <button key={t} type="button" title={t} aria-label={`${t}: ${m.name}`} onClick={(e) => { e.stopPropagation(); fn(); }} className={acao}><Icone className="size-4" /></button>
                          ))}
                          <a href={m.thumb} download={m.name} title="Download" aria-label={`Download: ${m.name}`} onClick={(e) => e.stopPropagation()} className={acao}><IconDownload className="size-4" /></a>
                        </div>
                      </div>
                    )}
                    <span className="pointer-events-none absolute left-2 top-2 z-[2] inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white"><Tipo className="mr-1 size-3" />{m.kind === "video" ? "Vídeo" : "Imagem"}</span>
                  </div>
                  <div className="p-3">
                    <p className="truncate text-sm font-medium" title={m.name}>{m.name}</p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      {m.sizeBytes ? <span>{kbOuMb(m.sizeBytes)}</span> : null}
                      {m.sizeBytes && m.width && m.height ? <span>•</span> : null}
                      {m.width && m.height ? <span>{proporcao(m.width, m.height)}</span> : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          // lista: um bloco só com divisórias; clicar na linha marca, clicar na miniatura abre o visualizador (sem parada de Tab, como na referência)
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            {page.rows.map((m) => {
              const on = sel.includes(m.id);
              const Tipo = m.kind === "video" ? Film : IconPhoto;
              return (
                <li key={m.id} onClick={() => toggle(m.id)} className={cn("relative flex cursor-pointer items-center gap-4 p-4 transition-colors duration-150 hover:bg-muted/50", on && "bg-primary/5")}>
                  <input type="checkbox" checked={on} onChange={() => toggle(m.id)} onClick={(e) => e.stopPropagation()} aria-label={`Selecionar ${m.name}`} className="peer sr-only" />
                  {/* foco = contorno nativo (auto 1px, cor ring/50 do base), como na referência */}
                  <span aria-hidden className={caixa(on, cn("size-5 peer-focus-visible:outline peer-focus-visible:[--tw-outline-style:auto]", !on && "border-muted-foreground/30 hover:border-primary/50"))}>{on && <Check className="size-3.5 text-white" />}</span>
                  {m.thumb
                    ? <div onClick={(e) => { e.stopPropagation(); abrir(m); }} className="shrink-0 cursor-pointer overflow-hidden rounded-lg"><Thumb m={m} className="size-12" /></div>
                    : <Thumb m={m} className="size-12 shrink-0 overflow-hidden rounded-lg" />}
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-base font-medium">{semExt(m.name)}</p>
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

      {/* na referência a divisória da paginação encosta na lista (cartão de 368px com 2 itens) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
        <span className="tabular-nums">Mostrando {filtered.length ? page.page * per + 1 : 0}-{Math.min((page.page + 1) * per, filtered.length)} de {filtered.length}</span>
        <div className="flex items-center gap-4">
          {/* "Exibir:" é texto solto, como na referência (clicar nele não abre a lista) */}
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

      <Visualizador items={vistas} index={ver} onIndex={setVer} onClose={() => setVer(null)} />

      {/* "Editar detalhes" da referência, só leitura: título com ícone, quadrado de até 400px à esquerda, divisória e "Detalhes" em 2 colunas.
          Sem "Enviado em" e "Uso": a mídia não guarda a data de envio nem quantas vezes foi usada. 50vw: centro da tela mesmo com a barra reservada */}
      <Dialog.Root open={!!detalhes} onOpenChange={(o) => !o && setDetalhes(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup className="fixed left-[50vw] top-1/2 z-50 grid max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {detalhes && (
              <>
                <Dialog.Title className="flex items-center gap-2 pr-6 text-lg leading-none font-semibold">{detalhes.kind === "video" ? <Film className="size-5 shrink-0" /> : <IconPhoto className="size-5 shrink-0" />}<span className="min-w-0 break-words">{detalhes.name}</span></Dialog.Title>
                {detalhes.thumb && <div className="relative aspect-square max-h-[400px] overflow-hidden rounded-lg bg-muted">{/* eslint-disable-line @next/next/no-img-element */}<img src={detalhes.thumb} alt={detalhes.name} className="absolute inset-0 size-full object-contain" /></div>}
                <div role="none" className="h-px bg-border" />
                <div className="space-y-3">
                  <h4 className="text-sm font-medium">Detalhes</h4>
                  <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                    {([["Tipo", tipoArquivo(detalhes)], ["Tamanho", detalhes.sizeBytes ? kbOuMb(detalhes.sizeBytes) : "—"], ["Dimensões", detalhes.width && detalhes.height ? `${detalhes.width} × ${detalhes.height}` : "—"], ["Proporção", detalhes.width && detalhes.height ? proporcao(detalhes.width, detalhes.height) : "—"]] as const).map(([k, v]) => (
                      <div key={k} className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>
                    ))}
                  </dl>
                </div>
              </>
            )}
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
