"use client";
import { useEffect, useEffectEvent, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Dica } from "@/components/dica";
import { IconChevronRight, IconRefresh, IconSearch } from "@/components/icons/tabler";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { catalogosDosPerfis } from "./actions";
import { CopiarId, Escolha } from "./escolha";
import { agruparPorBm, filtrarCatalogosPx, type CatalogoPx } from "./pixel-rules";
import { SELO, SELO_BASE, Selo, SemPixel } from "./pixels-view";

const COLS = "grid-cols-1 @xl:grid-cols-[auto_auto_auto_minmax(0,1fr)_9rem] @4xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.5fr)_7rem_minmax(0,1fr)_9rem]";
const linha = "relative grid items-start gap-x-4 gap-y-1 px-3 py-2";
const celula = "relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 @4xl:min-h-8";
const nomeBtn = "flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/50";
const campo = "h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const chave = "h-9 min-w-9 cursor-default gap-2 bg-transparent px-2 hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:bg-transparent dark:hover:bg-accent";
const vazio = "flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const NAO_LIDO = "Não deu para ler os pixels deste catálogo.";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const Chevron = ({ on }: { on: boolean }) => <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />;

export type Leitura = { lendo: boolean; em: string | null };
type Dados = { catalogos: CatalogoPx[]; bms: Set<string>; falhas: string[] };

// aba Catálogos de Pixels: lida só quando a aba abre e a cada Atualizar (recarga)
export function CatalogosAba({ q, buscar, aberto, alternar, semPixel, agrupar, mudar, recarga, dono, onCompartilhar, lendo, setLeitura }: {
  q: string; buscar: (v: string) => void; aberto: string | null; alternar: (id: string) => void; semPixel: boolean; agrupar: boolean;
  mudar: (m: Record<string, string | null>) => void; recarga: number; dono: boolean; onCompartilhar: (catalogId: string) => void;
  // a leitura fica no pai: ele gira o Atualizar e mostra a hora desta leitura, separada da dos pixels
  lendo: boolean; setLeitura: Dispatch<SetStateAction<Leitura>>;
}) {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [bm, setBm] = useState("");
  const vez = useRef(0);
  const lido = useEffectEvent(() => setLeitura({ lendo: false, em: new Date().toISOString() }));
  useEffect(() => {
    const minha = ++vez.current;
    void catalogosDosPerfis().then(
      (r) => {
        if (minha !== vez.current) return;
        lido();
        if (r.ok) { setDados({ catalogos: r.catalogos, bms: new Set(r.bms), falhas: r.falhas }); setErro(null); } else setErro(r.error);
      },
      () => { if (minha === vez.current) { lido(); setErro("Não deu para ler agora"); } },
    );
  }, [recarga, versao]);

  const todos = dados?.catalogos ?? [];
  const bmsLista = [...new Map(todos.map((c) => [c.bmId, c.bmName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const lista = filtrarCatalogosPx(todos, { q, bm: agrupar ? "" : bm, semPixel });
  const grupos = agruparPorBm(lista);
  const nomeBm = bmsLista.find(([id]) => id === bm)?.[1] ?? "Todas as BMs";

  const linhaCatalogo = (c: CatalogoPx) => {
    const on = aberto === c.id;
    const compartilhar = dono && (
      <Button variant="outline" className="h-8 w-full gap-1.5 px-3 has-[>svg]:px-2.5" aria-label={`Compartilhar um pixel com o catálogo ${c.name}`} onClick={() => onCompartilhar(c.id)}><IconShare />Compartilhar</Button>
    );
    return (
      <li key={c.id} className={cn(on && "bg-muted/30")}>
        <div className={cn(linha, COLS)}>
          <div className="flex min-w-0 flex-col @xl:col-span-4 @4xl:col-span-1">
            <button type="button" aria-expanded={on} onClick={() => alternar(c.id)} className={nomeBtn}><Chevron on={on} /><span className="min-w-0 break-words">{c.name}</span></button>
            <div className="relative z-10 pl-5.5"><CopiarId id={c.id} /></div>
          </div>
          <div className={cn(celula, "text-xs")}><span className="break-words">{c.bmName}</span></div>
          <div className="flex items-center text-xs tabular-nums @4xl:min-h-8">{c.products === null ? "-" : plural(c.products, "produto", "produtos")}</div>
          <div className={celula}>
            {!c.pixels ? <Dica text={NAO_LIDO}><span className="cursor-help text-xs text-muted-foreground">—</span></Dica>
              : !c.pixels.length ? <Dica text="Sem pixel, o anúncio de catálogo não mede vendas."><span className="cursor-help"><SemPixel /></span></Dica>
              : <span className="min-w-0 text-xs break-words" title={c.pixels.map((p) => p.name).join(", ")}>{c.pixels[0].name}{c.pixels.length > 1 && <span className="text-muted-foreground tabular-nums"> +{c.pixels.length - 1}</span>}</span>}
          </div>
          <div className={cn(celula, "w-full")}>{compartilhar}</div>
        </div>
        {on && (
          <div role="region" aria-label={c.name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
            {!c.pixels?.length ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{c.pixels ? "Sem pixel" : NAO_LIDO}{c.pixels && dono && <span className="w-36">{compartilhar}</span>}</div>
            ) : (
              <ul className="flex flex-col divide-y text-sm">
                {c.pixels.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                    <span className="flex min-w-0 flex-col gap-0.5"><span className="font-medium break-words">{p.name}</span><CopiarId id={p.id} /></span>
                    <Selo s={p.situacao} />
                    {p.dona && <span className="text-xs text-muted-foreground break-words">BM do pixel: {p.dona.name}</span>}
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
    <>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-64">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={q} maxLength={200} onChange={(e) => buscar(e.target.value)} className={campo} placeholder="Catálogo, BM ou pixel" aria-label="Buscar catálogo, BM ou pixel pelo nome ou ID" />
        </label>
        {!agrupar && (
          <Escolha
            aria={`BM: ${nomeBm}`} className="sm:w-48" placeholder="Nome ou ID da BM" buscaAria="Buscar BM pelo nome ou ID" semResultado="Nenhuma BM"
            conteudo={<span className="min-w-0 truncate">{nomeBm}</span>}
            opcoes={[{ id: "", busca: "Todas as BMs", conteudo: "Todas as BMs" }, ...bmsLista.map(([id, nome]) => ({ id, busca: `${nome} ${id}`, conteudo: <span className="min-w-0 break-words">{nome}</span> }))]}
            onEscolher={setBm}
          />
        )}
        <Button variant="outline" className={chave} aria-pressed={semPixel} onClick={() => mudar({ withoutPixel: semPixel ? null : "1" })}>Sem pixel</Button>
        <Button variant="outline" className={chave} aria-pressed={agrupar} onClick={() => { if (!agrupar) setBm(""); mudar({ group: agrupar ? null : "bm", open: null }); }}>Agrupar por BM</Button>
        {dados && <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">{agrupar ? plural(grupos.length, "BM", "BMs") : plural(lista.length, "catálogo", "catálogos")}</span>}
      </div>

      {dados && dados.falhas.length > 0 && (
        <div role="status" className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">{dados.falhas.map((f) => <p key={f}>{f}</p>)}</div>
      )}

      <section className="@container flex flex-col">
        <h1 className="sr-only">Pixels</h1>
        {lendo || (!dados && !erro) ? <div aria-hidden className="h-64 animate-pulse rounded-lg bg-muted/50" />
          : erro && !dados ? (
            <div className={vazio}><span>{erro}</span><Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => { setLeitura((l) => ({ ...l, lendo: true })); setVersao((v) => v + 1); }}><IconRefresh />Tentar de novo</Button></div>
          ) : !lista.length ? <div className={vazio}>Nenhum catálogo</div>
          : !agrupar ? (
            <>
              <div className={cn("hidden gap-x-4 border-b px-3 pb-1.5 text-xs font-medium text-muted-foreground @4xl:grid", COLS)}><span className="pl-5.5">Catálogo</span><span>BM</span><span>Produtos</span><span>Pixels</span><span className="sr-only">Compartilhar</span></div>
              <ul className="divide-y rounded-lg border">{lista.map(linhaCatalogo)}</ul>
            </>
          ) : (
            <ul className="divide-y rounded-lg border">
              {grupos.map((g) => {
                const on = aberto === g.id;
                const manda = dados!.bms.has(g.id);
                return (
                  <li key={g.id} className={cn(on && "bg-muted/30")}>
                    <div className={cn(linha, "grid-cols-1 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,1.2fr)]")}>
                      <div className="flex min-w-0 flex-col">
                        <button type="button" aria-expanded={on} onClick={() => alternar(g.id)} className={nomeBtn}><Chevron on={on} /><span className="min-w-0 break-words">{g.name}</span></button>
                        <div className="relative z-10 pl-5.5"><CopiarId id={g.id} /></div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs sm:min-h-8"><span className="tabular-nums">{plural(g.catalogos.length, "catálogo", "catálogos")}</span></div>
                      <div className="relative z-10 flex flex-wrap items-center gap-1.5 sm:min-h-8">
                        {manda ? (
                          <Dica text="Um perfil seu manda nesta BM."><span className={cn(SELO_BASE, SELO.recebendo, "cursor-help")}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />Você pode compartilhar por ela</span></Dica>
                        ) : (
                          <Dica text="Conecte um perfil que mande nesta BM."><span className="cursor-help text-xs text-muted-foreground">Nenhum perfil seu manda nela</span></Dica>
                        )}
                      </div>
                    </div>
                    {on && (
                      <div role="region" aria-label={g.name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
                        <ul className="divide-y rounded-lg border">{g.catalogos.map(linhaCatalogo)}</ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
      </section>
    </>
  );
}
