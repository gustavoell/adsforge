"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Dica } from "@/components/dica";
import { IconCheck, IconChevronRight, IconPlus, IconRefresh } from "@/components/icons/tabler";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button } from "@/components/ui/button";
import type { CatalogoInfo } from "@/lib/meta/catalogs";
import { cn } from "@/lib/utils";
import { CompartilharPixel } from "../pixels/compartilhar";
import { SEM_INFO, SITUACAO_LABEL, type Situacao } from "../pixels/pixel-rules";
import { Atualizado, Avatar, CopiarId, Escolha } from "./catalogo-view";
import { AbaConjuntos } from "./conjuntos";
import { plural, rotuloBm } from "./detalhe-logica";
import { ExcluirCatalogo, MenuCatalogo, RenomearCatalogo, type AcaoCatalogo } from "./dialogos";
import { AbaFontes } from "./fontes";
import { AbaProdutos, Erro, mudarUrl } from "./produtos";

type Perfil = { id: string; name: string };
export type PixelApp = { id: string; name: string; contas: { id: string }[] };
type Aba = "produtos" | "conjuntos" | "fontes";
const ABAS: [Aba, string][] = [["produtos", "Produtos"], ["conjuntos", "Conjuntos"], ["fontes", "Fontes de dados"]];
const ATUALIZAR: Record<Aba, [string, string]> = { produtos: ["Atualizar produtos", "Atualizando os produtos"], conjuntos: ["Atualizar conjuntos", "Atualizando os conjuntos"], fontes: ["Atualizar fontes de dados", "Atualizando as fontes de dados"] };
const outline = "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-background shadow-xs outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50";

// partes do resumo separadas por "·"; o clip esconde o ponto do começo de cada linha quebrada
function Resumo({ partes }: { partes: React.ReactNode[] }) {
  return (
    <span className="block min-w-0 [clip-path:inset(-100vh_-100vw_-100vh_0)]">
      <span className="-ml-2.5 flex flex-wrap items-center gap-y-0.5">
        {partes.filter(Boolean).map((p, i) => <span key={i} className="relative inline-flex max-w-full min-w-0 items-center pl-2.5"><span aria-hidden className="absolute left-0 w-2.5 text-center">·</span>{p}</span>)}
      </span>
    </span>
  );
}

export function CatalogoDetalhe({ perfis, perfil, catalogId, info, erro, situacao, pixelsApp, atualizadoEm, dono }: {
  perfis: Perfil[]; perfil: Perfil; catalogId: string; info: CatalogoInfo | null; erro: string | null; situacao: Record<string, Situacao>;
  pixelsApp: PixelApp[]; atualizadoEm: string; dono: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [aba, setAba] = useState<Aba>(() => (sp.get("aba") === "conjuntos" ? "conjuntos" : sp.get("aba") === "fontes" ? "fontes" : "produtos"));
  const [recarga, setRecarga] = useState(0);
  const [lendoAba, setLendo] = useState(false);
  const lendo = lendoAba && !!info; // sem info nenhuma aba está montada para chamar fim()
  const [falhaAtualizar, setFalhaAtualizar] = useState<string | null>(null);
  const [lidoEm, setLidoEm] = useState(atualizadoEm);
  const [contagem, setContagem] = useState<Partial<Record<Aba, number>>>({});
  const [acao, setAcao] = useState<AcaoCatalogo | null>(null);
  const [novo, setNovo] = useState(false);
  const ctx = { connectionId: perfil.id, catalogId };
  const nome = info?.name ?? catalogId;
  const lista = `/catalogo?perfil=${perfil.id}`;
  const contador = { ...contagem, produtos: info?.products ?? undefined };

  const atualizar = () => {
    if (lendo || pending) { toast("Já está atualizando."); return; }
    setLendo(!!info); setFalhaAtualizar(null); setRecarga((r) => r + 1);
    start(() => router.refresh()); // cabeçalho (nome, total de produtos, pixels)
  };
  const fim = (a: Aba) => (e?: string, n?: number) => {
    setLendo(false); setLidoEm(new Date().toISOString());
    setFalhaAtualizar(e ?? null);
    if (n !== undefined) setContagem((c) => ({ ...c, [a]: n }));
  };
  const trocarAba = (a: Aba) => { setAba(a); setLendo(false); mudarUrl({ aba: a === "produtos" ? null : a, q: null, situacao: null }); };

  const status = lendo || pending ? ATUALIZAR[aba][1] : falhaAtualizar ?? (!info && erro) ? `Não deu para atualizar: ${falhaAtualizar ?? erro}` : null;
  const compartilhar = dono && (
    <Button variant="outline" className="h-7 gap-1.5 px-2.5" aria-label={`Compartilhar um pixel com o catálogo ${nome}`} onClick={() => setAcao("compartilhar")}><IconShare />Compartilhar</Button>
  );

  return (
    <div className="flex flex-col gap-3 pb-20 sm:pb-0">
      <h1 className="sr-only">Catálogo</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Escolha
          aria={`Perfil: ${perfil.name}`} className="sm:w-auto sm:max-w-xs" placeholder="Nome do perfil" buscaAria="Buscar perfil" semResultado="Nenhum perfil"
          conteudo={<span className="flex min-w-0 items-center gap-2"><Avatar nome={perfil.name} /><span className="min-w-0 font-medium break-words">Perfil: {perfil.name}</span></span>}
          opcoes={perfis.map((p) => ({ id: p.id, busca: p.name, conteudo: <><Avatar nome={p.name} /><span className="min-w-0 flex-1 break-words">{p.name}</span>{p.id === perfil.id && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> }))}
          // o catálogo é do perfil: trocar de perfil volta para a lista dele
          onEscolher={(id) => { if (id !== perfil.id) router.push(`/catalogo?perfil=${id}`); }}
        />
        <nav aria-label="Você está em" className="min-w-0">
          <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            <li><button type="button" onClick={() => router.push(lista)} className="inline-flex h-auto cursor-pointer items-center gap-2 rounded-md px-0 py-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:underline">Catálogos</button></li>
            <li aria-hidden className="text-muted-foreground"><IconChevronRight className="size-4" /></li>
            <li aria-current="page" className="min-w-0 font-medium break-words [overflow-wrap:anywhere]">{nome}</li>
          </ol>
        </nav>
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {status ? <span role="status" className="text-xs text-muted-foreground">{status}</span> : <span role="status"><Atualizado key={lidoEm} iso={lidoEm} /></span>}
          <Dica text={ATUALIZAR[aba][0]}>
            <button type="button" aria-label={ATUALIZAR[aba][0]} onClick={atualizar} className={cn(outline, "size-8")}><IconRefresh className={cn("size-4", (lendo || pending) && "animate-spin")} /></button>
          </Dica>
          {info && <MenuCatalogo nome={nome} id={catalogId} bmId={info.bm?.id} dono={dono} onAcao={setAcao} aria="Mais ações do catálogo" className={cn(outline, "size-9")} />}
          {dono && info && aba === "produtos" && <Button className="h-9 gap-1.5 px-3" onClick={() => setNovo(true)}><IconPlus />Novo produto</Button>}
        </div>
      </div>

      {!info ? (
        <Erro texto={erro ?? "Não deu para ler este catálogo agora."} onTentar={() => start(() => router.refresh())} tentando={pending} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="tablist" aria-label="Partes do catálogo" className="inline-flex h-9 w-fit items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground">
              {ABAS.map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={aba === id} onClick={() => trocarAba(id)} className="inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap outline-none transition-[color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-selected:border-input aria-selected:bg-input/30 aria-selected:text-foreground aria-selected:shadow-sm">
                  {label}{contador[id] !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{contador[id]!.toLocaleString("pt-BR")}</span>}
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1 text-sm text-muted-foreground">
              <Resumo partes={[
                <CopiarId key="id" id={catalogId} />,
                info.bm && <span key="bm" className="break-words [overflow-wrap:anywhere]">{rotuloBm(info.bm.name)}</span>,
                info.products !== null && <span key="n" className="tabular-nums">{plural(info.products, "produto", "produtos")}</span>,
                !info.pixels ? (
                  <Dica key="px" text="Não deu para ler os pixels deste catálogo na última atualização."><span className="cursor-help">Pixels não lidos</span></Dica>
                ) : !info.pixels.length ? (
                  <span key="px" className="inline-flex flex-wrap items-center gap-2">
                    <Dica text="Sem pixel, o anúncio de catálogo não mede vendas."><span className="inline-flex cursor-help items-center gap-1 rounded-full border border-[#fabe23]/20 bg-[#ffbf26]/8 px-2 py-0.5 text-xs font-medium text-[#fbbf24]"><span aria-hidden className="size-1.5 rounded-full bg-current" />Sem pixel</span></Dica>
                    {compartilhar}
                  </span>
                ) : (
                  <ul key="px" className="flex min-w-0 flex-wrap gap-1">
                    {info.pixels.map((p) => {
                      const s = situacao[p.id] ? SITUACAO_LABEL[situacao[p.id]] : SEM_INFO;
                      return (
                        <li key={p.id}>
                          <Dica text={`ID ${p.id}, ${s}`}>
                            <button type="button" aria-label={`${p.name}, ID ${p.id}, ${s}`} className="inline-flex min-h-6 cursor-help items-center gap-1 rounded-full border px-2 py-0.5 text-left text-xs text-foreground">
                              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50" /><span className="break-words">{p.name}</span>
                            </button>
                          </Dica>
                        </li>
                      );
                    })}
                  </ul>
                ),
              ]} />
            </div>
          </div>

          {aba === "produtos" && (
            <AbaProdutos ctx={ctx} catalogo={nome} bmId={info.bm?.id ?? null} total={info.products} dono={dono} recarga={recarga} onFim={fim("produtos")}
              novo={novo} onNovo={setNovo} onMudou={() => start(() => router.refresh())} />
          )}
          {aba === "conjuntos" && <AbaConjuntos ctx={ctx} dono={dono} recarga={recarga} onFim={fim("conjuntos")} />}
          {aba === "fontes" && <AbaFontes ctx={ctx} recarga={recarga} onFim={fim("fontes")} />}
        </>
      )}

      {acao === "renomear" && <RenomearCatalogo ctx={ctx} nome={nome} onClose={() => setAcao(null)} onFeito={() => start(() => router.refresh())} />}
      {acao === "excluir" && <ExcluirCatalogo ctx={ctx} nome={nome} produtos={info?.products ?? null} onClose={() => setAcao(null)} onFeito={() => router.push(lista)} />}
      {acao === "compartilhar" && <CompartilharPixel alvo={{ tipo: "catalogos", pixelId: null, marcadas: [catalogId] }} onClose={() => setAcao(null)} pixels={pixelsApp} contas={[]} bms={[]} />}
    </div>
  );
}
