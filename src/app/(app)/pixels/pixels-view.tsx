"use client";
import { Menu } from "@base-ui/react/menu";
import { Radar, TriangleAlert, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { selectClass } from "@/components/app/filter-bar";
import { Select } from "@/components/app/select";
import { Dica } from "@/components/dica";
import { IconCheck, IconChevronDown, IconChevronRight, IconHelpCircle, IconRefresh, IconSearch, IconUsers, IconX } from "@/components/icons/tabler";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { caixa } from "../catalogo/coluna-filtro";
import { ha } from "../catalogo/logica";
import { AtualizadoHa } from "./atualizado-ha";
import { CatalogosAba, type Leitura } from "./catalogos-aba";
import { CompartilharPixel, type Alvo, type Tipo } from "./compartilhar";
import { Avatar, CopiarId, Escolha } from "./escolha";
import { casaSituacaoConta, emUso, filtrarContas, SEM_BM, SEM_INFO, SITUACAO_LABEL, type ContaAlvo, type Situacao, type SituacaoConta } from "./pixel-rules";

export type PixelRow = { key: string; id: string; name: string; account: string; accountId: string; bm: string | null; bmId?: string | null; ativa: boolean; perfil?: string | null };
// lido na Meta junto com a situação: BM dona e último evento
export type PixelMeta = { dona: { id: string; name: string } | null; ultimoEvento: number | null };
type Bm = { id: string; name: string };
type Pixel = { id: string; name: string; bms: Bm[]; dona: Bm | null; contas: { name: string; id: string; ativa: boolean; bm: string | null }[] };
type Ordem = "problemas" | "recente" | "contas" | "nome";
const PESO: Record<Situacao, number> = { indisponivel: 0, nunca: 1, parado: 2, recebendo: 3 }; // "Problemas primeiro"

const CINZA = "border-border/60 bg-muted text-muted-foreground";
export const SELO: Record<Situacao, string> = { recebendo: "border-[#4dd980]/20 bg-[#4dd980]/8 text-[#4ade80]", parado: "border-[#fabe23]/20 bg-[#ffbf26]/8 text-[#fbbf24]", nunca: CINZA, indisponivel: CINZA };
// colunas da referência, inclusive as quebras abaixo de @4xl
const COLS = "grid-cols-[fit-content(50%)_minmax(0,1fr)] @xl:grid-cols-[fit-content(50%)_minmax(0,1fr)_10rem] @4xl:grid-cols-[minmax(0,1fr)_10rem_14rem_10rem] @4xl:gap-x-3 @5xl:grid-cols-[minmax(0,1fr)_10rem_15rem_10rem] @5xl:gap-x-4";
const COLS_C = "grid-cols-1 @xl:grid-cols-[auto_auto_minmax(0,1fr)_9rem] @4xl:grid-cols-[minmax(0,2.5fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_9rem]";
const cabecalho = "hidden gap-x-4 border-b px-3 pb-1.5 text-xs font-medium text-muted-foreground @4xl:grid";
const celula = "relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 @4xl:min-h-8";
const linha = "relative grid items-start gap-x-4 gap-y-1 px-3 py-2";
const lista = "flex flex-col divide-y text-sm";
const coluna = "contents lg:flex lg:min-w-0 lg:flex-col lg:gap-3";
const itemLista = "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5";
export const SELO_BASE = "inline-flex w-fit max-w-full shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-left text-xs font-medium whitespace-normal";
// toggle colado da referência (Em uso/Todos, Ativas/Todas): sem espaço entre os botões e sem sombra
const colado = "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 border border-input bg-transparent px-3 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] first:rounded-l-md last:rounded-r-md not-first:border-l-0 hover:bg-accent hover:text-accent-foreground focus:z-10 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-accent aria-checked:text-accent-foreground";
const vazio = "flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const campo = "h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const chave = "h-9 min-w-9 cursor-default gap-2 bg-transparent px-2 hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:bg-transparent dark:hover:bg-accent";
const nomeBtn = "flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/50";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// partes separadas por "·" como na referência
function Partes({ children, className }: { children: ReactNode[]; className?: string }) {
  return (
    <span className={cn("flex min-w-0 flex-wrap items-center", className)}>
      {children.filter(Boolean).map((c, i) => (
        <span key={i} className={cn("relative inline-flex max-w-full min-w-0 items-center break-words", i > 0 && "pl-2.5")}>
          {i > 0 && <span aria-hidden className="absolute left-0 w-2.5 text-center">·</span>}{c}
        </span>
      ))}
    </span>
  );
}

export function Selo({ s }: { s: Situacao | undefined }) {
  return (
    <span className={cn(SELO_BASE, s ? SELO[s] : CINZA)}>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", !s || SELO[s] === CINZA ? "bg-muted-foreground/50" : "bg-current")} />
      {s ? SITUACAO_LABEL[s] : SEM_INFO}
    </span>
  );
}

export const SemPixel = () => (
  <span className={cn(SELO_BASE, SELO.parado)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />Sem pixel</span>
);

// um pixel pode estar em várias contas: a lista agrupa por pixel e mostra "onde está"
export function PixelsView({ rows, contas, situacao, meta = {}, filas = {}, dono, perfis, lidoEm, falhou }: {
  rows: PixelRow[]; contas: ContaAlvo[]; situacao: Record<string, Situacao>; meta?: Record<string, PixelMeta>; filas?: Record<string, { n: number; ultima: string }>;
  dono: boolean; perfis: Bm[]; lidoEm: string; falhou?: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  // aba, busca, linha aberta e chaves na URL como na referência (?tab=accounts, ?q=, ?open=, ?withoutPixel=1, ?group=bm); sem pedir a página de novo ao servidor
  const aba = sp.get("tab") === "accounts" ? "contas" : sp.get("tab") === "catalogs" ? "catalogos" : "pixels";
  const aberto = sp.get("open");
  const semPixel = sp.get("withoutPixel") === "1";
  const agrupar = sp.get("group") === "bm";
  const perfilUrl = sp.get("perfil");
  const perfil = perfilUrl === "todos" ? "" : perfilUrl ?? (perfis.length === 1 ? perfis[0].id : "");
  const mudar = (m: Record<string, string | null>, push = true) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
    window.history[push ? "pushState" : "replaceState"](null, "", p.size ? `?${p}` : window.location.pathname);
  };
  const [q, setQ] = useState(sp.get("q") ?? "");
  const buscar = (v: string) => { setQ(v); mudar({ q: v.trim() ? v : null }, false); };
  const [sit, setSit] = useState<"" | Situacao | "sem">("");
  const [sitConta, setSitConta] = useState<SituacaoConta>("ativas");
  const [aviso, setAviso] = useState(true);
  const [leitura, setLeitura] = useState(true);
  const [ordem, setOrdem] = useState<Ordem>("problemas");
  const [bm, setBm] = useState("");
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  const agora = Date.parse(lidoEm); // instante da leitura no servidor: render puro
  const [recarga, setRecarga] = useState(0);
  const [cat, setCat] = useState<Leitura>(() => ({ lendo: aba === "catalogos", em: null })); // leitura própria da aba Catálogos
  const lendo = pending || (aba === "catalogos" && cat.lendo);
  // na aba Catálogos, Atualizar relê só os catálogos (lidos na Meta pela própria aba)
  const ler = () => {
    if (aba !== "catalogos") return start(() => router.refresh());
    setCat((c) => ({ ...c, lendo: true })); setRecarga((r) => r + 1);
  };

  const rowsP = useMemo(() => (perfil ? rows.filter((r) => r.perfil === perfil) : rows), [rows, perfil]);
  const contasP = useMemo(() => (perfil ? contas.filter((c) => c.perfil === perfil) : contas), [contas, perfil]);
  const ativaDe = useMemo(() => new Map(contas.map((c) => [c.fb, c.ativa])), [contas]);
  const todos = useMemo(() => {
    const m = new Map<string, Pixel>();
    const bmsDe = new Map<string, Map<string, string>>();
    for (const r of rowsP) {
      const p = m.get(r.id) ?? { id: r.id, name: r.name, bms: [], dona: meta[r.id]?.dona ?? null, contas: [] };
      p.contas.push({ name: r.account, id: r.accountId, ativa: ativaDe.get(r.accountId) ?? r.ativa, bm: r.bm });
      const b = bmsDe.get(r.id) ?? new Map<string, string>();
      if (r.bm) b.set(r.bmId ?? r.bm, r.bm);
      bmsDe.set(r.id, b);
      m.set(r.id, p);
    }
    // BM do pixel: a dona lida na Meta; sem ela, as BMs das contas onde ele está
    return [...m.values()].map((p) => ({ ...p, bms: p.dona ? [p.dona] : [...bmsDe.get(p.id)!].map(([id, name]) => ({ id, name })) }));
  }, [rowsP, meta, ativaDe]);
  const usoDe = (p: Pixel) => emUso(situacao[p.id], filas[p.id]?.ultima, agora);
  const [uso, setUso] = useState<"uso" | "todos">(() => (todos.some(usoDe) ? "uso" : "todos"));

  const t = q.trim().toLowerCase();
  const tc = t.replace(/^act_/, "");
  const buscados = todos.filter((p) => !t || p.name.toLowerCase().includes(t) || p.id.includes(t)
    || p.bms.some((b) => b.name.toLowerCase().includes(t) || b.id.includes(t)) || p.contas.some((c) => c.name.toLowerCase().includes(t) || c.id.includes(tc)));
  const nUso = buscados.filter(usoDe).length;
  // o estado inicial vale só na montagem: depois de Ler de novo, Perfil ou outra leitura sem nenhum em uso, mostra Todos
  const usoEf = uso === "uso" && !t && nUso === 0 ? "todos" : uso;
  const pixels = buscados
    .filter((p) => (usoEf === "todos" || usoDe(p)) && (!sit || (sit === "sem" ? !situacao[p.id] : situacao[p.id] === sit))
      && (!bm || (bm === SEM_BM ? !p.bms.length : p.bms.some((b) => b.id === bm))))
    .sort((a, b) => (ordem === "nome" ? 0
      : ordem === "contas" ? b.contas.length - a.contas.length
        : ordem === "recente" ? (meta[b.id]?.ultimoEvento ?? 0) - (meta[a.id]?.ultimoEvento ?? 0)
          : PESO[situacao[a.id] ?? "nunca"] - PESO[situacao[b.id] ?? "nunca"]) || a.name.localeCompare(b.name));

  // pixels de cada conta (id sem act_)
  const pixelsDaConta = useMemo(() => {
    const m = new Map<string, { id: string; name: string }[]>();
    for (const r of rowsP) m.set(r.accountId, [...(m.get(r.accountId) ?? []), { id: r.id, name: r.name }]);
    return m;
  }, [rowsP]);
  const bmsContas = useMemo(() => {
    const m = new Map<string, [string, number]>();
    for (const c of contasP) if (c.bmId) m.set(c.bmId, [c.bmName ?? c.bmId, (m.get(c.bmId)?.[1] ?? 0) + 1]);
    return [...m].sort((a, b) => a[1][0].localeCompare(b[1][0]));
  }, [contasP]);
  const bmsPixels = useMemo(() => {
    const m = new Map<string, [string, number]>();
    for (const p of todos) for (const b of p.bms) m.set(b.id, [b.name, (m.get(b.id)?.[1] ?? 0) + 1]);
    return [...m].sort((a, b) => a[1][0].localeCompare(b[1][0]));
  }, [todos]);
  const contasVisiveis = filtrarContas(contasP, { q, bm, soAtivas: false, esconder: false, jaTem: new Set(), pixels: pixelsDaConta })
    .filter((c) => casaSituacaoConta(c.status ?? (c.ativa ? "ativa" : null), sitConta) && (!semPixel || !pixelsDaConta.get(c.fb)?.length));
  const grupos = useMemo(() => {
    const m = new Map<string, [string, ContaAlvo[]]>();
    for (const c of contasVisiveis) m.set(c.bmId ?? "", [c.bmName ?? "Sem BM", [...(m.get(c.bmId ?? "")?.[1] ?? []), c]]);
    return [...m].sort((a, b) => (a[0] ? 1 : 0) - (b[0] ? 1 : 0) || a[1][0].localeCompare(b[1][0])); // "Sem BM" primeiro
  }, [contasVisiveis]);

  const abrir = (tipo: Tipo, pixelId: string | null, marcadas: string[] = []) => setAlvo({ tipo, pixelId, marcadas });
  const trocarAba = (a: "pixels" | "contas" | "catalogos") => { setQ(""); if (a === "catalogos" && aba !== a) setCat((c) => ({ ...c, lendo: true })); mudar({ tab: a === "contas" ? "accounts" : a === "catalogos" ? "catalogs" : null, q: null, open: null }); };
  const alternar = (id: string) => mudar({ open: aberto === id ? null : id });

  const semBm = contasP.filter((c) => !c.bmId).length;
  const perfilAtual = perfis.find((p) => p.id === perfil);
  const opcoesBm = (lista: [string, [string, number]][], sem: boolean) => [
    { id: "", busca: "Todas as BMs", conteudo: "Todas as BMs" },
    ...lista.map(([id, [nome, n]]) => ({ id, busca: `${nome} ${id}`, conteudo: <span className="min-w-0 break-words">{nome} ({n})</span> })),
    ...(sem ? [{ id: SEM_BM, busca: "Sem BM", conteudo: "Sem BM" }] : []),
  ];
  const nomeBm = bm === SEM_BM ? "Sem BM" : (aba === "pixels" ? bmsPixels : bmsContas).find(([id]) => id === bm)?.[1][0] ?? "Todas as BMs";

  const linhaConta = (c: ContaAlvo) => {
    const px = pixelsDaConta.get(c.fb) ?? [];
    const on = aberto === `act_${c.fb}`;
    return (
      <li key={c.fb} className={cn(on && "bg-muted/30")}>
        <div className={cn(linha, COLS_C)}>
          <div className="flex min-w-0 flex-col @xl:col-span-3 @4xl:col-span-1">
            <button type="button" aria-expanded={on} onClick={() => alternar(`act_${c.fb}`)} className={nomeBtn}>
              <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
              <span className="min-w-0 break-words">{c.name}</span>
            </button>
            <div className="relative z-10 pl-5.5"><CopiarId id={`act_${c.fb}`} /></div>
          </div>
          <div className={cn(celula, "text-xs @max-4xl:self-center @xl:@max-4xl:pl-5.5")}>{c.bmName ? <span className="break-words">{c.bmName}</span> : <span className="text-muted-foreground">Sem BM</span>}</div>
          <div className={cn(celula, "@max-4xl:self-center")}>{px.length ? <span className="text-xs tabular-nums">{plural(px.length, "pixel", "pixels")}</span> : <SemPixel />}</div>
          <div className={cn(celula, "w-full @xl:col-start-4 @xl:row-start-1 @4xl:col-start-auto @4xl:row-start-auto")}>
            {dono && !!todos.length && (
              <Button variant="outline" className="h-8 w-full gap-1.5 px-2.5 text-sm" aria-label={`Compartilhar um pixel com a conta ${c.name}`} onClick={() => abrir("contas", null, [c.fb])}>
                <IconShare /> Compartilhar
              </Button>
            )}
          </div>
        </div>
        {on && (
          <div role="region" aria-label={c.name} className="border-t p-3 motion-safe:animate-in motion-safe:fade-in-0">
            {!px.length ? <p className="text-sm text-muted-foreground">Nenhum pixel</p> : (
              <ul className="flex flex-col gap-2">
                {px.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium break-words">{p.name}</span>
                    <CopiarId id={p.id} />
                    <Selo s={situacao[p.id]} />
                    {meta[p.id]?.dona && <span className="text-xs text-muted-foreground">BM do pixel: {meta[p.id]!.dona!.name}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {aviso && semBm > 0 && bmsContas.length > 0 && (
        <div role="status" className="flex h-10 items-center gap-2 rounded-[10px] border border-amber-500/30 bg-amber-500/10 px-3 text-[13px] text-amber-200">
          <TriangleAlert className="size-4 shrink-0" />
          <span>{semBm} {semBm === 1 ? "conta sem BM" : "contas sem BM"}</span>
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => { setQ(""); mudar({ tab: "accounts", q: null, open: null }); setBm(SEM_BM); }}>Ver contas</button>
          <button type="button" aria-label="Fechar aviso" className="ml-auto text-amber-200/70 hover:text-amber-200" onClick={() => setAviso(false)}><X className="size-4" /></button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {aba === "catalogos" ? (
          <Dica text="Os catálogos aparecem de todos os seus perfis.">
            <span tabIndex={0} className="inline-flex min-h-9 min-w-0 cursor-help items-center gap-2 rounded-md border border-input px-3 text-sm font-medium shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <IconUsers className="size-4 shrink-0 text-muted-foreground" />Todos os perfis<span className="sr-only">. Os catálogos aparecem de todos os seus perfis.</span>
            </span>
          </Dica>
        ) : <Escolha
          aria={`Perfil: ${perfilAtual?.name ?? "Todos os perfis"}`} className="sm:w-auto sm:max-w-xs" placeholder="Nome do perfil" buscaAria="Buscar perfil" semResultado="Nenhum perfil"
          conteudo={<span className="flex min-w-0 items-center gap-2">{perfilAtual ? <Avatar nome={perfilAtual.name} /> : <IconUsers className="size-4 shrink-0 text-muted-foreground" />}<span className="min-w-0 font-medium break-words">Perfil: {perfilAtual?.name ?? "Todos os perfis"}</span></span>}
          opcoes={[
            { id: "", busca: "Todos os perfis", conteudo: <><IconUsers className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 break-words">Todos os perfis</span>{!perfilAtual && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> },
            ...perfis.map((p) => ({ id: p.id, busca: p.name, conteudo: <><Avatar nome={p.name} /><span className="min-w-0 flex-1 break-words">{p.name}</span>{p.id === perfil && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> })),
          ]}
          // "Todos os perfis" vira ?perfil=todos quando há um perfil só (o padrão seria ele)
          onEscolher={(id) => { setBm(""); mudar({ perfil: id || (perfis.length === 1 ? "todos" : null), open: null }); }}
        />}
        <div role="tablist" className="inline-flex h-9 w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground">
          {([["pixels", "Pixels"], ["contas", "Contas"], ["catalogos", "Catálogos"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => trocarAba(id)} className="inline-flex h-[calc(100%-1px)] cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-selected:border-input aria-selected:bg-input/30 aria-selected:text-foreground aria-selected:shadow-sm">{label}</button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-2">
          {aba !== "catalogos" ? <AtualizadoHa iso={lidoEm} /> : cat.em && <AtualizadoHa key={cat.em} iso={cat.em} />}
          <Button variant="outline" size="icon" aria-label="Atualizar" title="Atualizar" disabled={lendo} onClick={ler}><IconRefresh className={cn(lendo && "animate-spin")} /></Button>
        </span>
      </div>

      {leitura && aba !== "catalogos" && (
        <div className="flex min-h-9 flex-col gap-2 rounded-md border bg-muted/40 text-sm">
          <div className="flex items-start gap-2 py-[3px] pr-[3px] pl-3">
            <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <Partes className="min-h-7">
              {[
                <Dica key="n" text="Os pixels vêm da sincronização de cada perfil; a situação e a BM são lidas na Meta ao abrir esta tela." className="leading-relaxed">
                  <button type="button" className="min-h-6 cursor-help rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{plural(contasP.length, "conta lida", "contas lidas")}</button>
                </Dica>,
                <span key="t" suppressHydrationWarning>Lido às {new Date(lidoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>,
                falhou && <span key="f" className="text-[#fbbf24]">A Meta não respondeu para algum perfil; confira o token em Perfis Facebook</span>,
              ]}
            </Partes>
            </div>
            <span className="flex min-h-7 shrink-0 items-center gap-1">
              <Button variant="outline" className="h-7 gap-1.5 px-2.5 text-sm" disabled={pending} onClick={ler}><IconRefresh className={cn(pending && "animate-spin")} /> Ler de novo</Button>
              <button type="button" aria-label="Fechar" onClick={() => setLeitura(false)} className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconX className="size-4" /></button>
            </span>
          </div>
        </div>
      )}

      {aba === "catalogos" ? (
        <CatalogosAba
          q={q} buscar={buscar} aberto={aberto} alternar={alternar} semPixel={semPixel} agrupar={agrupar} mudar={mudar} recarga={recarga} dono={dono} lendo={cat.lendo} setLeitura={setCat}
          onCompartilhar={(id) => abrir("catalogos", null, [id])}
        />
      ) : (<>
      <div className="flex flex-wrap items-center gap-2">
        {aba === "pixels" && (
          <>
            <div role="group" aria-label="Quais pixels" className="flex w-fit items-center rounded-md">
              {([["uso", "Em uso", nUso], ["todos", "Todos", buscados.length]] as const).map(([id, label, n]) => (
                <button key={id} type="button" role="radio" aria-checked={usoEf === id} onClick={() => setUso(id)} className={cn(colado, "h-9")}>{label} {n}</button>
              ))}
            </div>
            <Dica text="Usado em fila nos últimos 30 dias ou com evento nos últimos 7." className="leading-relaxed">
              <button type="button" aria-label="O que é em uso" className="-my-1 -mr-1 ml-1 grid size-6 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconHelpCircle className="size-3.5" /></button>
            </Dica>
          </>
        )}
        <label className={aba === "pixels" ? "relative w-full sm:w-auto sm:min-w-56 sm:flex-1" : "relative w-full sm:w-64"}>
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search" value={q} maxLength={200} onChange={(e) => buscar(e.target.value)} className={campo}
            placeholder={aba === "pixels" ? "Pixel, BM ou conta" : "Conta, BM ou pixel"}
            aria-label={aba === "pixels" ? "Buscar pixel, BM ou conta pelo nome ou ID" : "Buscar conta, BM ou pixel pelo nome ou ID"}
          />
        </label>
        {aba === "pixels" ? (
          <>
            <Select aria-label="Situação" className={cn(selectClass, "h-9 w-44")} value={sit} onChange={(e) => setSit(e.target.value as "" | Situacao | "sem")}>
              <option value="">Situação: todas</option>
              {(["recebendo", "parado", "nunca", "indisponivel"] as const).map((k) => <option key={k} value={k}>{SITUACAO_LABEL[k]}</option>)}
              <option value="sem">{SEM_INFO}</option>
            </Select>
            <Escolha
              aria={`BM do pixel: ${nomeBm}`} className="sm:w-48" placeholder="Nome ou ID da BM" buscaAria="Buscar BM pelo nome ou ID" semResultado="Nenhuma BM"
              conteudo={<span className="min-w-0 truncate">{nomeBm}</span>} opcoes={opcoesBm(bmsPixels, todos.some((p) => !p.bms.length))} onEscolher={setBm}
            />
            {/* como na referência: a lista diz "Problemas primeiro" etc. e o gatilho, "Ordem: …" */}
            <Select aria-label="Ordem" className={cn(selectClass, "h-9")} value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}
              valor={(v: string) => `Ordem: ${({ problemas: "Problemas", recente: "Evento mais recente", contas: "Mais contas", nome: "Nome" } as Record<string, string>)[v]}`}>
              <option value="problemas">Problemas primeiro</option>
              <option value="recente">Evento mais recente</option>
              <option value="contas">Mais contas</option>
              <option value="nome">Nome</option>
            </Select>
          </>
        ) : (
          <>
            <Select aria-label="Situação" className={cn(selectClass, "h-9 w-40")} value={sitConta} onChange={(e) => setSitConta(e.target.value as SituacaoConta)}>
              <option value="ativas">Ativas</option>
              <option value="desativadas">Desativadas</option>
              <option value="pendencia">Com pendência</option>
              <option value="todas">Todas</option>
            </Select>
            {!agrupar && <Escolha
              aria={`BM: ${nomeBm}`} className="sm:w-48" placeholder="Nome ou ID da BM" buscaAria="Buscar BM pelo nome ou ID" semResultado="Nenhuma BM"
              conteudo={<span className="min-w-0 truncate">{nomeBm}</span>} opcoes={opcoesBm(bmsContas, semBm > 0)} onEscolher={setBm}
            />}
            <Button variant="outline" className={chave} aria-pressed={semPixel} onClick={() => mudar({ withoutPixel: semPixel ? null : "1" })}>Sem pixel</Button>
            <Button variant="outline" className={chave} aria-pressed={agrupar} onClick={() => { if (!agrupar) setBm(""); mudar({ group: agrupar ? null : "bm", open: null }); }}>Agrupar por BM</Button>
            <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">{agrupar ? plural(grupos.length, "BM", "BMs") : plural(contasVisiveis.length, "conta", "contas")}</span>
          </>
        )}
      </div>

      <section className="@container flex flex-col">
        <h1 className="sr-only">Pixels</h1>
        {aba === "pixels" ? (
          !pixels.length ? (
            t ? (
              <div className={vazio}><span>Nenhum pixel para essa busca</span><Button variant="outline" className="h-8" onClick={() => buscar("")}>Limpar busca</Button></div>
            ) : (
              <div className="p-6">
                <EmptyState icon={Radar} title={rowsP.length ? "Nada encontrado" : "Nenhum pixel ainda"} text={rowsP.length ? "Ajuste os filtros." : "Os pixels aparecem aqui depois de sincronizar os perfis."} />
              </div>
            )
          ) : (
            <>
              <div className={cn(cabecalho, COLS)}><span className="pl-5.5">Pixel</span><span>Situação</span><span>Onde está</span><span className="sr-only">Compartilhar</span></div>
              <ul className="divide-y rounded-lg border">
                {pixels.map((p) => {
                  const on = aberto === p.id;
                  return (
                    <li key={p.id} className={cn(on && "bg-muted/30")}>
                      <div className={cn(linha, "@4xl:min-h-16", COLS)}>
                        <div className="flex min-w-0 flex-col col-span-2 @4xl:col-span-1">
                          <button type="button" aria-expanded={on} onClick={() => alternar(p.id)} className={nomeBtn}>
                            <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
                            <span className="min-w-0 break-words">{p.name}</span>
                          </button>
                          <div className="relative z-10 pl-5.5"><span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground"><span className="break-words">{p.bms.length ? p.bms.map((b) => b.name).join(", ") : "Sem BM"}</span></span></div>
                        </div>
                        <div className={cn(celula, "@xl:@max-4xl:pl-5.5 @max-4xl:self-center")}><Selo s={situacao[p.id]} /></div>
                        <div className={cn(celula, "text-xs text-muted-foreground tabular-nums @max-4xl:self-center")}>
                          <Partes>{[plural(p.contas.length, "conta", "contas"), p.bms.length ? plural(p.bms.length, "BM", "BMs") : "nenhuma BM"]}</Partes>
                        </div>
                        <div className={cn(celula, "w-full col-span-2 @xl:col-span-1 @xl:col-start-3 @xl:row-start-1 @4xl:col-start-auto @4xl:row-start-auto")}>{dono && <MenuCompartilhar nome={p.name} onPick={(tp) => abrir(tp, p.id)} />}</div>
                      </div>
                      {on && <PixelAberto p={p} fila={filas[p.id]} ultimo={meta[p.id]?.ultimoEvento ?? null} agora={agora} />}
                    </li>
                  );
                })}
              </ul>
            </>
          )
        ) : !contasVisiveis.length ? (
          <div className={vazio}>Nenhuma conta</div>
        ) : !agrupar ? (
          <>
            <div className={cn(cabecalho, COLS_C)}><span className="pl-5.5">Conta</span><span>BM</span><span>Pixels</span><span className="sr-only">Compartilhar</span></div>
            <ul className="divide-y rounded-lg border">{contasVisiveis.map(linhaConta)}</ul>
          </>
        ) : (
          <ul className="divide-y rounded-lg border">
            {grupos.map(([bmId, [nome, itens]]) => {
              const on = aberto === `bm_${bmId}`;
              const sem = itens.filter((c) => !pixelsDaConta.get(c.fb)?.length).length;
              return (
                <li key={bmId} className={cn(on && "bg-muted/30")}>
                  <div className={cn(linha, "grid-cols-1 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,1.2fr)]")}>
                    <div className="flex min-w-0 flex-col">
                      <button type="button" aria-expanded={on} onClick={() => alternar(`bm_${bmId}`)} className={nomeBtn}>
                        <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
                        <span className="min-w-0 break-words">{nome}</span>
                      </button>
                      {bmId && <div className="relative z-10 pl-5.5"><CopiarId id={bmId} /></div>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:min-h-8">
                      <span className="tabular-nums">{plural(itens.length, "conta", "contas")}</span>
                      {sem > 0 && <span className={cn(SELO_BASE, SELO.parado)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />{sem} sem pixel</span>}
                    </div>
                    <div className={cn(celula, "sm:min-h-8")} />
                  </div>
                  {on && (
                    <div role="region" aria-label={nome} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
                      <ul className="divide-y rounded-lg border">{itens.map(linhaConta)}</ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </>)}

      {alvo && <CompartilharPixel alvo={alvo} onClose={() => setAlvo(null)} pixels={todos} contas={contasP} bms={bmsContas.map(([id, [nome]]) => [id, nome])} />}
    </div>
  );
}

// região da linha aberta: ID, uso em filas e os cartões Contas / BMs com o pixel
function PixelAberto({ p, fila, ultimo, agora }: { p: Pixel; fila?: { n: number; ultima: string }; ultimo: number | null; agora: number }) {
  const [q, setQ] = useState("");
  const [soAtivas, setSoAtivas] = useState(true);
  const t = q.trim().toLowerCase().replace(/^act_/, "");
  const contas = p.contas.filter((c) => (!soAtivas || c.ativa) && (!t || c.name.toLowerCase().includes(t) || c.id.includes(t) || !!c.bm?.toLowerCase().includes(t)));
  const cartao = (titulo: string, corpo: ReactNode) => (
    <section className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-medium text-muted-foreground">{titulo}</h3></div>
      {corpo}
    </section>
  );
  return (
    <div role="region" aria-label={p.name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
      <div className="flex flex-col gap-3">
        <div className="text-xs text-muted-foreground">
          <Partes>
            {[
              <CopiarId key="id" id={p.id} />,
              fila && <span key="n" className="tabular-nums">Usado em {plural(fila.n, "fila", "filas")} (30 dias)</span>,
              fila && <span key="u">Última fila {ha(agora - Date.parse(fila.ultima))}</span>,
              ultimo && <span key="e">Último evento {ha(agora - ultimo)}</span>,
            ]}
          </Partes>
        </div>
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start">
          {/* colunas da referência: Contas (e Catálogos) à esquerda, BMs (e Eventos) à direita; abaixo de lg, a ordem intercala */}
          <div className={coluna}><div className="order-1 min-w-0 lg:order-none">{cartao(`Contas ${p.contas.length}`, (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative w-full sm:w-56">
                  <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input type="search" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} placeholder="Conta ou BM" aria-label="Buscar conta ou BM pelo nome ou ID" className={campo} />
                </label>
                <div role="group" aria-label="Situação" className="flex w-fit items-center rounded-md">
                  {([[true, "Ativas"], [false, "Todas"]] as const).map(([v, label]) => (
                    <button key={label} type="button" role="radio" aria-checked={soAtivas === v} onClick={() => setSoAtivas(v)} className={cn(colado, "h-8")}>{label}</button>
                  ))}
                </div>
              </div>
              {!contas.length ? <p className="text-xs text-muted-foreground">Nenhuma conta</p> : (
                <ul className={lista}>
                  {contas.map((c) => (
                    <li key={c.id} className={itemLista}>
                      <span className="flex min-w-0 flex-col">
                        <span className="break-words">{c.name}</span>
                        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><CopiarId id={`act_${c.id}`} /><span className="break-words">{c.bm ?? "Sem BM"}</span></span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ))}</div></div>
          <div className={coluna}><div className="order-2 min-w-0 lg:order-none">{cartao("BMs com o pixel", p.dona ? (
            <ul className="flex flex-col divide-y">
              <li className="flex flex-col gap-1 py-1.5">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm break-words">{p.dona.name}</span>
                  <span className={cn(SELO_BASE, SELO.recebendo)}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />Dona</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><CopiarId id={p.dona.id} /></span>
              </li>
            </ul>
          ) : <p className="text-xs text-muted-foreground">{SEM_INFO}</p>)}</div></div>
        </div>
      </div>
    </div>
  );
}

const ITENS: [Tipo, string][] = [["contas", "Contas"], ["bm", "Outra BM"], ["catalogos", "Catálogos"]];

function MenuCompartilhar({ nome, onPick }: { nome: string; onPick: (t: Tipo) => void }) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={`Compartilhar o pixel ${nome}`} className={cn(buttonVariants({ variant: "outline" }), "h-8 w-full gap-1.5 px-2.5 text-sm")}>
        <IconShare /> Compartilhar <IconChevronDown className="size-3.5 opacity-60" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(caixa, "min-w-44 rounded-[8px] p-1")}>
            {ITENS.map(([tp, label]) => (
              <Menu.Item key={tp} onClick={() => onPick(tp)} className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground">{label}</Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
