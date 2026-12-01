"use client";
import { Popover } from "@base-ui/react/popover";
import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/empty-state";
import { Dica } from "@/components/dica";
import { IconCheck, IconChevronDown, IconChevronRight, IconCopy, IconInfoCircle, IconPlus, IconRefresh, IconSearch } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { filtrarCatalogos, type Catalogo } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { caixa, ColunaFiltro } from "./coluna-filtro";
import { aplicarColunas, contador, filtroAtivo, ha, type Coluna, type FiltroColuna, type Ordem } from "./logica";
import { CompartilharPixel } from "../pixels/compartilhar";
import type { PixelApp } from "./detalhe-view";
import { ExcluirCatalogo, MenuCatalogo, RenomearCatalogo, type AcaoCatalogo } from "./dialogos";
import { NovoCatalogo } from "./novo-catalogo";

type Perfil = { id: string; name: string };

// @container como na referência: abaixo de @4xl a linha vira uma coluna e o cabeçalho some
const cols = "grid-cols-1 @4xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.5fr)_7rem_minmax(0,1.6fr)_4.5rem]";
const gatilho = "inline-flex min-h-9 cursor-pointer w-full items-center justify-between gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-1.5 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const chave = "h-9 min-w-9 cursor-default gap-2 bg-transparent px-2 hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:bg-transparent dark:hover:bg-accent dark:aria-pressed:bg-accent";
// mt-2: na referência a caixa fica num flex-col gap-2 abaixo do cabeçalho (a lista não tem esse vão)
const vazio = "mt-2 flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const COLUNAS: [Coluna, string][] = [["nome", "Catálogo"], ["bm", "BM"], ["produtos", "Produtos"], ["pixels", "Pixels"]];
const iniciais = (n: string) => n.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

export function CopiarId({ id }: { id: string }) {
  return (
    <button
      type="button" aria-label={`Copiar ${id}`}
      // fica sobre o clique da linha
      // cópia local: copyText já avisaria a falha e sairiam dois avisos
      onClick={(e) => { e.stopPropagation(); void Promise.resolve().then(() => navigator.clipboard.writeText(id)).then(() => toast.success("Copiado para a área de transferência"), () => toast(`Não deu para copiar aqui. Selecione e copie: ${id}`)); }}
      className="inline-flex max-w-full min-w-0 items-start gap-1 rounded bg-muted px-1.5 py-0.5 text-left font-mono text-xs hover:bg-primary/15 hover:text-primary"
    >
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{id}</span><IconCopy className="size-3 shrink-0 opacity-60" />
    </button>
  );
}

// "Atualizado há …" no formato da referência a partir da leitura no servidor; reavalia a cada 30 s
export function Atualizado({ iso }: { iso: string }) {
  const [now, setNow] = useState(() => Date.parse(iso));
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return <span className="text-xs leading-4 text-muted-foreground">Atualizado {ha(now - Date.parse(iso))}</span>;
}

// gatilho + popover w-72 com busca no topo (Perfil e BM da referência)
export function Escolha({ aria, className, conteudo, placeholder, buscaAria, semResultado, opcoes, onEscolher }: {
  aria: string; className: string; conteudo: ReactNode; placeholder: string; buscaAria: string; semResultado: string;
  opcoes: { id: string; busca: string; conteudo: ReactNode }[]; onEscolher: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // destaque do teclado como no cmdk da referência: começa na 1ª opção, ↑/↓ movem, Enter escolhe
  const [ativo, setAtivo] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const t = q.trim().toLowerCase();
  const lista = opcoes.filter((o) => !t || o.busca.toLowerCase().includes(t));
  const escolher = (id: string) => { setOpen(false); setQ(""); onEscolher(id); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setAtivo(0); if (!o) setQ(""); }}>
      <Popover.Trigger role="combobox" aria-label={aria} className={cn(gatilho, className)}>
        {conteudo}<IconChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={campo} className={cn(caixa, "w-72 rounded-[8px] p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <IconSearch className="size-4 shrink-0 opacity-50" />
              <input ref={campo} value={q} onChange={(e) => { setQ(e.target.value); setAtivo(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + lista.length) % Math.max(lista.length, 1)); }
                  else if (e.key === "Enter" && lista[ativo]) { e.preventDefault(); escolher(lista[ativo].id); }
                }}
                placeholder={placeholder} aria-label={buscaAria} className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-[300px] overflow-y-auto p-1">
              {!lista.length ? <p className="py-6 text-center text-sm">{semResultado}</p> : lista.map((o, i) => (
                <button key={o.id} type="button" data-selected={i === ativo || undefined} onMouseEnter={() => setAtivo(i)} onClick={() => escolher(o.id)} className={cn("flex w-full cursor-default items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-sm outline-none focus-visible:bg-accent", i === ativo && "bg-accent text-accent-foreground")}>
                  {o.conteudo}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export const Avatar = ({ nome }: { nome: string }) => <span className="grid size-5 shrink-0 place-items-center rounded-full border border-primary/20 bg-muted text-[10px] font-medium">{iniciais(nome)}</span>;

function Linha({ c, dono, onAbrir, onAcao }: { c: Catalogo; dono: boolean; onAbrir: () => void; onAcao: (a: AcaoCatalogo) => void }) {
  return (
    <li>
      <div className={cn("relative grid cursor-pointer items-start gap-x-4 gap-y-1 px-3 py-2 hover:bg-muted/30", cols)}>
        <div className="flex min-w-0 flex-col">
          <button type="button" onClick={onAbrir} className="flex min-h-8 min-w-0 cursor-pointer items-center rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
            <span className="min-w-0 break-words">{c.name}</span>
          </button>
          <div className="relative z-10"><CopiarId id={c.id} /></div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs @4xl:min-h-8"><span className="break-words">{c.bmName}</span></div>
        <div className="flex items-center text-xs tabular-nums @4xl:min-h-8">{c.products === null ? "—" : `${c.products.toLocaleString("pt-BR")} ${c.products === 1 ? "produto" : "produtos"}`}</div>
        <div className="relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 @4xl:min-h-8">
          {!c.pixels ? <span className="text-xs text-muted-foreground">Pixels não lidos</span>
            : !c.pixels.length ? <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">Sem pixel</span>
            : (
              <ul className="flex min-w-0 flex-wrap gap-1">
                {c.pixels.map((p) => (
                  // a situação do pixel não é lida: "Sem informação" é o rótulo da referência para o desconhecido
                  <li key={p.id}>
                    <Dica text={`ID ${p.id}, Sem informação`}>
                      <button type="button" aria-label={`${p.name}, ID ${p.id}, Sem informação`} className="inline-flex min-h-6 min-w-0 cursor-help items-center gap-1 rounded-full border px-2 py-0.5 text-left text-xs focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50" /><span className="break-words">{p.name}</span>
                      </button>
                    </Dica>
                  </li>
                ))}
              </ul>
            )}
        </div>
        <div className="relative z-10 flex items-center justify-end gap-1.5 @4xl:min-h-8">
          <MenuCatalogo
            nome={c.name} id={c.id} bmId={c.bmId} dono={dono} onAbrir={onAbrir} onAcao={onAcao}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md outline-none transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50"
          />
          <IconChevronRight className="hidden size-4 text-muted-foreground @4xl:block" />
        </div>
      </div>
    </li>
  );
}

export function CatalogoView({ perfis, perfilId, bms, rows, avisos, atualizadoEm, podeCriar, pixels = [] }: {
  perfis: Perfil[]; perfilId: string | null; bms: { id: string; name: string }[]; rows: Catalogo[]; avisos: string[]; atualizadoEm: string; podeCriar: boolean; pixels?: PixelApp[];
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const busca = useRef<HTMLInputElement>(null);
  // filtros na URL como na referência (?q=, ?bm=, ?semPixel=1, ?agrupar=bm&aberta=): replace, sem entrar no histórico, e sem pedir a página de novo ao servidor
  const [q, setQ] = useState(sp.get("q") ?? "");
  const bm = sp.get("bm") ?? "";
  const semPixel = sp.get("semPixel") === "1";
  const agrupar = sp.get("agrupar") === "bm";
  const aberta = sp.get("aberta");
  const mudar = (m: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
    window.history.replaceState(null, "", p.size ? `?${p}` : window.location.pathname);
  };
  const [colunas, setColunas] = useState<Partial<Record<Coluna, FiltroColuna>>>({});
  const [ordem, setOrdem] = useState<Ordem>(null);
  const [novo, setNovo] = useState(false);
  const [acao, setAcao] = useState<{ a: AcaoCatalogo; c: Catalogo } | null>(null);
  const comPixels = rows.some((r) => r.pixels);
  // "Sem pixel" só vale quando a Meta devolveu os pixels (pixels vazio = nenhum conectado); sem leitura não esconde nada
  const lista = useMemo(
    () => aplicarColunas(filtrarCatalogos(rows, q, bm).filter((c) => !semPixel || !comPixels || c.pixels?.length === 0), colunas, ordem),
    [rows, q, bm, semPixel, comPixels, colunas, ordem],
  );
  const grupos = useMemo(() => {
    const m = new Map<string, [string, Catalogo[]]>();
    for (const c of lista) m.set(c.bmId, [c.bmName, [...(m.get(c.bmId)?.[1] ?? []), c]]);
    return [...m].sort((x, y) => x[1][0].localeCompare(y[1][0], "pt-BR"));
  }, [lista]);
  const nColunas = Object.values(colunas).filter(filtroAtivo).length;
  const ativos = [q.trim(), bm, semPixel].filter(Boolean).length + nColunas;
  const soBusca = !!q.trim() && ativos === 1;
  const perfil = perfis.find((p) => p.id === perfilId);
  const bmAtual = bms.find((b) => b.id === bm);

  const limpar = () => {
    setQ(""); setColunas({});
    mudar({ q: null, bm: null, semPixel: null });
    busca.current?.focus();
  };
  const botaoLimpar = <Button variant="outline" className="h-8 gap-1.5 px-3 text-muted-foreground" onClick={limpar}>Limpar filtros</Button>;

  if (!perfil) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="sr-only">Catálogo</h1>
        <EmptyState icon={ShoppingBag} title="Nenhum perfil conectado" text="Conecte um perfil do Facebook para listar e criar catálogos." action={<Link href="/conexoes" className={buttonVariants()}>Ir para Perfis</Link>} />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-20 sm:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <Escolha
          aria={`Perfil: ${perfil.name}`} className="sm:w-auto sm:max-w-xs" placeholder="Nome do perfil" buscaAria="Buscar perfil" semResultado="Nenhum perfil"
          conteudo={<span className="flex min-w-0 items-center gap-2"><Avatar nome={perfil.name} /><span className="min-w-0 font-medium break-words">Perfil: {perfil.name}</span></span>}
          opcoes={perfis.map((p) => ({ id: p.id, busca: p.name, conteudo: <><Avatar nome={p.name} /><span className="min-w-0 flex-1 break-words">{p.name}</span>{p.id === perfil.id && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> }))}
          onEscolher={(id) => { if (id !== perfil.id) start(() => router.push(`/catalogo?perfil=${id}`)); }}
        />
        <div className="flex items-center gap-2 sm:ml-auto">
          <Atualizado iso={atualizadoEm} />
          <Dica text="Atualizar catálogos">
            <Button variant="outline" size="icon" className="size-8" aria-label="Atualizar catálogos" disabled={pending} onClick={() => start(() => router.refresh())}>
              <IconRefresh className={cn(pending && "animate-spin")} />
            </Button>
          </Dica>
          {podeCriar && <Button className="h-8 gap-1.5 border-0 px-2.5" onClick={() => setNovo(true)} disabled={!bms.length}><IconPlus /> Novo catálogo</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-64">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={busca} type="search" value={q} maxLength={200} placeholder="Catálogo ou ID" aria-label="Buscar catálogo pelo nome ou ID"
            onChange={(e) => { setQ(e.target.value); mudar({ q: e.target.value.trim() ? e.target.value : null }); }}
            className="h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
        {!agrupar && (
          <Escolha
            aria={`BM: ${bmAtual?.name ?? "Todas as BMs"}`} className="sm:w-48" placeholder="Nome ou ID da BM" buscaAria="Buscar BM pelo nome ou ID" semResultado="Nenhuma BM"
            conteudo={<span className="min-w-0 break-words">{bmAtual?.name ?? "Todas as BMs"}</span>}
            opcoes={[{ id: "", busca: "Todas as BMs", conteudo: "Todas as BMs" }, ...bms.map((b) => ({ id: b.id, busca: `${b.name} ${b.id}`, conteudo: <span className="min-w-0 break-words">{b.name}</span> }))]}
            onEscolher={(id) => mudar({ bm: id || null })}
          />
        )}
        <Button variant="outline" className={chave} aria-pressed={semPixel} disabled={!comPixels && !semPixel} onClick={() => mudar({ semPixel: semPixel ? null : "1" })}>Sem pixel</Button>
        <Button variant="outline" className={chave} aria-pressed={agrupar} onClick={() => mudar({ agrupar: agrupar ? null : "bm", aberta: null })}>Agrupar por BM</Button>
        {ativos > 0 && <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{ativos} {ativos === 1 ? "filtro ativo" : "filtros ativos"}{botaoLimpar}</span>}
        <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">{contador(lista.length, rows.length)}</span>
      </div>

      {avisos.length > 0 && (
        <div role="status" className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
          {avisos.map((a) => <p key={a}>{a}</p>)}
        </div>
      )}

      <section className="@container flex flex-col">
        <h1 className="sr-only">Catálogo</h1>
        {!agrupar && (
          <div className={cn("hidden gap-x-4 border-b px-3 pb-1.5 @4xl:grid text-xs font-medium text-muted-foreground", cols)}>
            {COLUNAS.map(([col, h]) => (
              <span key={col}>
                <ColunaFiltro
                  titulo={h} col={col} rows={rows} filtro={colunas[col]}
                  onFiltro={(f) => setColunas((x) => ({ ...x, [col]: f }))} onOrdem={(dir) => setOrdem({ col, dir })}
                />
              </span>
            ))}
            <span />
          </div>
        )}
        {!rows.length ? (
          <div className={vazio}>
            <span>Nenhum catálogo neste perfil</span>
            <Dica text="Criou pelo Facebook agora? Use Atualizar catálogos.">
              <button type="button" aria-label="Por que pode estar vazio" className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><IconInfoCircle className="size-4" /></button>
            </Dica>
          </div>
        ) : !lista.length ? (
          <div className={vazio}><span>{soBusca ? "Nenhum catálogo com esse nome ou ID." : "Nenhum catálogo com esses filtros."}</span>{botaoLimpar}</div>
        ) : !agrupar ? (
          <ul className="divide-y rounded-lg border">{lista.map((c) => <Linha key={c.id} c={c} dono={podeCriar} onAbrir={() => router.push(`/catalogo?perfil=${perfil.id}&catalogo=${c.id}`)} onAcao={(a) => setAcao({ a, c })} />)}</ul>
        ) : (
          <ul className="divide-y rounded-lg border">
            {grupos.map(([bmId, [nome, itens]]) => {
              const on = aberta === bmId;
              return (
                <li key={bmId} className={cn(on && "bg-muted/30")}>
                  <div className="relative grid items-start gap-x-4 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.6fr)]">
                    <div className="flex min-w-0 flex-col">
                      <button type="button" aria-expanded={on} onClick={() => mudar({ aberta: on ? null : bmId })} className="flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/50">
                        <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
                        <span className="min-w-0 break-words">{nome}</span>
                      </button>
                      <div className="relative z-10 pl-5.5"><span className="flex flex-wrap items-center gap-1.5"><CopiarId id={bmId} /></span></div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:min-h-8"><span className="tabular-nums">{itens.length} {itens.length === 1 ? "catálogo" : "catálogos"}</span></div>
                  </div>
                  {on && (
                    <div role="region" aria-label={nome} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
                      <ul className="divide-y rounded-lg border">{itens.map((c) => <Linha key={c.id} c={c} dono={podeCriar} onAbrir={() => router.push(`/catalogo?perfil=${perfil.id}&catalogo=${c.id}`)} onAcao={(a) => setAcao({ a, c })} />)}</ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {acao?.a === "renomear" && <RenomearCatalogo ctx={{ connectionId: perfil.id, catalogId: acao.c.id }} nome={acao.c.name} onClose={() => setAcao(null)} onFeito={() => router.refresh()} />}
      {acao?.a === "excluir" && <ExcluirCatalogo ctx={{ connectionId: perfil.id, catalogId: acao.c.id }} nome={acao.c.name} produtos={acao.c.products} onClose={() => setAcao(null)} onFeito={() => router.refresh()} />}
      {acao?.a === "compartilhar" && <CompartilharPixel alvo={{ tipo: "catalogos", pixelId: null, marcadas: [acao.c.id] }} onClose={() => setAcao(null)} pixels={pixels} contas={[]} bms={[]} />}
      {podeCriar && <NovoCatalogo open={novo} onClose={() => setNovo(false)} perfil={perfil} bms={bms} onCriado={() => router.refresh()} />}
    </div>
  );
}
