"use client";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Select } from "@/components/app/select";
import { Dica } from "@/components/dica";
import { IconExternalLink, IconInfoCircle, IconPhoto, IconPlayerPlay, IconPlus, IconRefresh, IconSearch, IconTrash } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campanhas";
import { IconDots } from "@/components/icons/tabler-catalogo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { lerProdutos, type Produto } from "./actions";
import { CopiarId } from "./catalogo-view";
import { caixa } from "./coluna-filtro";
import { contagemProdutos, estadoProdutos, estoque, mensagemSemAchado, motivoRejeicao, precoTexto, SITUACAO_PRODUTO, SITUACOES, type SituacaoProduto, type Variante } from "./detalhe-logica";
import { CriarConjunto, EditarEmMassa, ExcluirProdutos, gerenciador, TrocarCodigo, TrocarImagem, type Ctx } from "./dialogos";
import { ProdutoForm } from "./produto-form";

export const busca = "h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 pl-8 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
export const caixaVazia = "flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const GRADE = "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-3 @3xl:grid-cols-[1.5rem_minmax(0,1fr)_11rem_8.5rem_7rem_4.75rem]";
const marcar = "size-[18px] shrink-0 cursor-pointer rounded-[4px] border-muted-foreground/60 accent-primary";
const item = "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground";
const SELO: Record<Variante, string> = {
  success: "border-[#4dd980]/20 bg-[#4dd980]/8 text-[#4ade80]", destructive: "border-destructive/20 bg-destructive/8 text-destructive",
  warning: "border-[#fabe23]/20 bg-[#ffbf26]/8 text-[#fbbf24]", muted: "border-border/60 bg-muted text-muted-foreground",
};

export function Erro({ texto, onTentar, tentando }: { texto: string; onTentar: () => void; tentando?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border p-4">
      <p role="alert" className="text-sm break-words">{texto}</p>
      <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={onTentar} disabled={tentando}><IconRefresh className={cn(tentando && "animate-spin")} />Tentar de novo</Button>
    </div>
  );
}

export const Esqueleto = () => <div aria-hidden className="flex flex-col gap-2">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/50" />)}</div>;

// "Buscar" da referência: confirma com Enter ou depois de uma pausa
export function useBuscaConfirmada(inicial: string, onConfirmar: (v: string) => void) {
  const [q, setQ] = useState(inicial);
  const ultimo = useRef(inicial);
  const confirmar = (v: string) => { if (v.trim() !== ultimo.current.trim()) { ultimo.current = v; onConfirmar(v.trim()); } };
  useEffect(() => { const t = setTimeout(() => confirmar(q), 500); return () => clearTimeout(t); });
  return { q, setQ, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") confirmar(q); } };
}

export const mudarUrl = (m: Record<string, string | null>) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
  window.history.replaceState(null, "", `?${p}`);
};

type Janela = { tipo: "editar" | "codigo" | "excluir" | "massa" | "imagem" | "conjunto"; produtos: Produto[] } | null;

export function AbaProdutos({ ctx, catalogo, bmId, total, dono, recarga, onFim, novo, onNovo, onMudou }: {
  ctx: Ctx; catalogo: string; bmId: string | null; total: number | null; dono: boolean; recarga: number; onFim: (erro?: string) => void;
  novo: boolean; onNovo: (v: boolean) => void; onMudou: () => void;
}) {
  const inicial = useSearchParams();
  const [qConf, setQConf] = useState(inicial.get("q") ?? "");
  const [situacao, setSituacao] = useState<SituacaoProduto | "">(() => ((SITUACOES as string[]).includes(inicial.get("situacao") ?? "") ? (inicial.get("situacao") as SituacaoProduto) : ""));
  const b = useBuscaConfirmada(qConf, (v) => { setQConf(v); mudarUrl({ q: v || null }); });
  const [items, setItems] = useState<Produto[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [lidos, setLidos] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [mais, setMais] = useState<{ lendo: boolean; erro: string | null }>({ lendo: false, erro: null });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [janela, setJanela] = useState<Janela>(null);
  const [versao, setVersao] = useState(0);
  const vez = useRef(0);
  const filtro = !!qConf || !!situacao;

  useEffect(() => {
    const minha = ++vez.current;
    void lerProdutos({ ...ctx, q: qConf, situacao, after: null }).then(
      (r) => {
        if (minha !== vez.current) return;
        setCarregando(false);
        if (!r.ok) { setErro(r.error); setItems([]); onFim(r.error); return; }
        setErro(null); setItems(r.items); setAfter(r.after); setLidos(r.lidos); setSel(new Set()); onFim();
      },
      () => { if (minha === vez.current) { setCarregando(false); setErro("Não deu para ler os produtos deste catálogo agora."); onFim("Falha ao falar com o servidor."); } },
    );
    // onFim e ctx mudam a cada render do pai; a leitura depende só da busca, da situação e de Atualizar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qConf, situacao, recarga, versao]);

  const recomecar = () => { setCarregando(true); setVersao((v) => v + 1); };
  const proximos = async () => {
    if (!after || mais.lendo) return;
    setMais({ lendo: true, erro: null });
    try {
      const r = await lerProdutos({ ...ctx, q: qConf, situacao, after });
      if (!r.ok) { setMais({ lendo: false, erro: r.error }); return; }
      setItems((x) => [...x, ...r.items.filter((p) => !x.some((y) => y.id === p.id))]); setAfter(r.after); setLidos((n) => n + r.lidos);
      setMais({ lendo: false, erro: null });
    } catch {
      setMais({ lendo: false, erro: "Falha ao falar com o servidor." });
    }
  };
  const mudou = () => { onMudou(); recomecar(); };
  const limpar = () => { b.setQ(""); setQConf(""); setSituacao(""); mudarUrl({ q: null, situacao: null }); };
  const estado = estadoProdutos({ carregados: items.length, falhou: !!erro, carregando, temProxima: !!after, filtroAtivo: filtro });
  const marcados = items.filter((p) => sel.has(p.id));
  const todos = useRef<HTMLInputElement>(null);
  useEffect(() => { if (todos.current) todos.current.indeterminate = marcados.length > 0 && marcados.length < items.length; });
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const abrir = (tipo: NonNullable<Janela>["tipo"], produtos: Produto[]) => setJanela({ tipo, produtos });

  return (
    <div className="flex flex-col gap-3">
      {dono && marcados.length > 0 && (
        <div role="region" aria-label="Produtos marcados" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
          <span className="text-sm font-medium tabular-nums">{marcados.length} {marcados.length === 1 ? "selecionado" : "selecionados"}</span>
          <Dica text="A seleção vale só para os produtos já carregados. Use Carregar mais para marcar outros.">
            <button type="button" aria-label="Sobre a seleção" className="cursor-help text-muted-foreground"><IconInfoCircle className="size-4" /></button>
          </Dica>
          <Button variant="ghost" className="h-8 px-3" onClick={() => setSel(new Set())}>Limpar</Button>
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => abrir("massa", marcados)}><IconPencil />Editar</Button>
            <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => abrir("imagem", marcados)}><IconPhoto />Trocar imagem</Button>
            <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => abrir("conjunto", marcados)}><IconPlus />Criar conjunto</Button>
            <Button variant="outline" className="h-8 gap-1.5 px-3 text-destructive" onClick={() => abrir("excluir", marcados)}><IconTrash />Excluir</Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-auto sm:max-w-88 sm:flex-[1_1_14rem]">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={b.q} maxLength={200} onChange={(e) => b.setQ(e.target.value)} onKeyDown={b.onKeyDown} placeholder="Produto ou código" aria-label="Buscar produto pelo nome ou código" className={busca} />
        </label>
        <Select aria-label="Situação" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30 sm:w-auto" value={situacao}
          onChange={(e) => { const v = e.target.value as SituacaoProduto | ""; setSituacao(v); mudarUrl({ situacao: v || null }); }}>
          <option value="">Situação: todas</option>
          {SITUACOES.map((s) => <option key={s} value={s}>{SITUACAO_PRODUTO[s].filtro}</option>)}
        </Select>
        {estado === "lista" && <span className="text-xs text-muted-foreground tabular-nums sm:ml-auto">{contagemProdutos(items.length, filtro ? null : total)}</span>}
      </div>

      {estado === "carregando" ? <Esqueleto />
        : estado === "erro" ? <Erro texto={erro || "Não deu para ler os produtos deste catálogo agora."} onTentar={recomecar} tentando={carregando} />
        : estado === "vazio" ? (
          <div className={caixaVazia}>
            <span>0 produtos neste catálogo</span>
            {dono && <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => onNovo(true)}><IconPlus />Novo produto</Button>}
          </div>
        ) : estado === "semAchado" || estado === "continuar" ? (
          <div className={caixaVazia}>
            <span>{mensagemSemAchado({ q: qConf, situacao, lidos: estado === "continuar" ? lidos : undefined })}</span>
            {estado === "continuar"
              ? <Button variant="outline" className="h-8 gap-1.5 px-3" disabled={mais.lendo} onClick={() => void proximos()}>{mais.lendo && <IconRefresh className="animate-spin" />}Buscar nos próximos</Button>
              : <Button variant="outline" className="h-8 px-3" onClick={limpar}>Limpar filtros</Button>}
          </div>
        ) : (
          <div className="@container flex flex-col gap-3">
            <div className="rounded-lg border">
              <div className={cn(GRADE, "items-center border-b px-3 py-2 text-xs font-medium text-muted-foreground")}>
                <span className="flex items-center">{dono && <input ref={todos} type="checkbox" className={marcar} aria-label={`Marcar os ${items.length} produtos carregados`} checked={marcados.length === items.length} onChange={() => setSel(marcados.length === items.length ? new Set() : new Set(items.map((p) => p.id)))} />}</span>
                <span>Produto</span>
                <span className="hidden @3xl:block">Situação</span><span className="hidden @3xl:block">Preço</span><span className="hidden @3xl:block">Estoque</span>
                <span className="sr-only">Ações</span>
              </div>
              <ul aria-label="Produtos do catálogo" className="divide-y">
                {items.map((p) => <Linha key={p.id} p={p} dono={dono} marcado={sel.has(p.id)} catalogId={ctx.catalogId} bmId={bmId} onMarcar={() => alternar(p.id)} onJanela={abrir} />)}
              </ul>
            </div>
            {after && (
              <div className="flex flex-col items-center gap-2">
                {mais.erro && <p role="alert" className="text-sm text-destructive">{mais.erro}</p>}
                <Button variant="outline" className="h-8 gap-1.5 px-3" disabled={mais.lendo} onClick={() => void proximos()}>{mais.lendo && <IconRefresh className="animate-spin" />}{mais.erro ? "Tentar de novo" : "Carregar mais"}</Button>
              </div>
            )}
          </div>
        )}

      {novo && <ProdutoForm ctx={ctx} catalogo={catalogo} onClose={() => onNovo(false)} onFeito={mudou} />}
      {janela?.tipo === "editar" && <ProdutoForm ctx={ctx} catalogo={catalogo} produto={janela.produtos[0]} onClose={() => setJanela(null)} onFeito={mudou} />}
      {janela?.tipo === "codigo" && <TrocarCodigo ctx={ctx} produto={janela.produtos[0]} onClose={() => setJanela(null)} onFeito={mudou} />}
      {janela?.tipo === "excluir" && <ExcluirProdutos ctx={ctx} produtos={janela.produtos} onClose={() => setJanela(null)} onFeito={mudou} />}
      {janela?.tipo === "massa" && <EditarEmMassa ctx={ctx} produtos={janela.produtos} onClose={() => setJanela(null)} onFeito={mudou} />}
      {janela?.tipo === "imagem" && <TrocarImagem ctx={ctx} produtos={janela.produtos} onClose={() => setJanela(null)} onFeito={mudou} />}
      {janela?.tipo === "conjunto" && <CriarConjunto ctx={ctx} produtos={janela.produtos} onClose={() => setJanela(null)} onFeito={() => { setSel(new Set()); onMudou(); }} />}
    </div>
  );
}

function Miniatura({ p }: { p: Produto }) {
  const [falhou, setFalhou] = useState(false);
  const sem = !p.image_url || falhou;
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground">
      {sem ? (
        <Dica text={p.image_url ? "A imagem não carregou" : "Sem imagem"}><span className="grid place-items-center"><IconPhoto className="size-4" /></span></Dica>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- imagem externa do catálogo, sem otimização do Next
        <img src={p.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(true)} className="size-full object-cover" />
      )}
      {p.video && (
        <Dica text="Produto com vídeo">
          <span className="absolute right-0.5 bottom-0.5 grid size-4 place-items-center rounded-full bg-black/75"><IconPlayerPlay className="size-2.5 text-white" /></span>
        </Dica>
      )}
    </span>
  );
}

function Linha({ p, dono, marcado, catalogId, bmId, onMarcar, onJanela }: {
  p: Produto; dono: boolean; marcado: boolean; catalogId: string; bmId: string | null; onMarcar: () => void; onJanela: (t: NonNullable<Janela>["tipo"], ps: Produto[]) => void;
}) {
  const nome = p.name ?? p.id;
  const s = SITUACAO_PRODUTO[p.situacao];
  const preco = precoTexto(p.price, p.sale_price);
  const est = estoque(p.availability);
  const comercio = p.situacao === "rejected" ? `https://business.facebook.com/commerce/catalogs/${catalogId}/products/rejected${bmId ? `?business_id=${bmId}` : ""}` : gerenciador(catalogId, bmId);
  const editar = () => dono && onJanela("editar", [p]);
  return (
    <li
      className={cn(GRADE, "cursor-pointer items-start gap-y-2 px-3 py-3 hover:bg-muted/40 @3xl:min-h-16 @3xl:items-center", marcado && "bg-primary/5")}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a,input,[role=menu]") && !window.getSelection()?.toString()) editar(); }}
    >
      <span className="flex h-10 items-center">{dono && <input type="checkbox" className={marcar} checked={marcado} onChange={onMarcar} aria-label={`Marcar ${nome}`} />}</span>
      <div className="flex min-w-0 items-start gap-3">
        <Miniatura p={p} />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <button type="button" onClick={editar} className="text-left text-sm font-medium break-words hover:underline">{nome}</button>
          {p.retailer_id && (
            <span className="flex items-center gap-1">
              <CopiarId id={p.retailer_id} />
              <Dica text="Código do produto. Precisa ser igual ao que o pixel do site envia."><button type="button" aria-label="Sobre o código do produto" className="cursor-help text-muted-foreground"><IconInfoCircle className="size-3.5" /></button></Dica>
            </span>
          )}
        </div>
      </div>
      <div className="col-start-3 row-start-1 flex items-center justify-end gap-1 @3xl:col-start-6">
        {dono && <Button variant="ghost" size="icon" className="size-8" aria-label={`Editar ${nome}`} onClick={editar}><IconPencil /></Button>}
        <Menu.Root>
          <Menu.Trigger aria-label={`Mais ações de ${nome}`} className="grid size-8 cursor-pointer place-items-center rounded-md border border-input bg-background shadow-xs outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"><IconDots className="size-4" /></Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
              <Menu.Popup className={cn(caixa, "w-64 rounded-md p-1")}>
                {p.url && <Menu.LinkItem closeOnClick href={p.url} target="_blank" rel="noreferrer" className={item}><IconExternalLink className="size-4 text-muted-foreground" />Abrir página do produto</Menu.LinkItem>}
                <Menu.LinkItem closeOnClick href={comercio} target="_blank" rel="noreferrer" className={item}><IconExternalLink className="size-4 text-muted-foreground" />Ver no Gerenciador de Comércio</Menu.LinkItem>
                {dono && <>
                  <Menu.Item onClick={() => onJanela("codigo", [p])} className={item}><IconPencil className="size-4 text-muted-foreground" />Trocar código do produto</Menu.Item>
                  <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                  <Menu.Item onClick={() => onJanela("excluir", [p])} className={cn(item, "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive")}><IconTrash className="size-4" />Excluir produto</Menu.Item>
                </>}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <div className="col-start-2 flex flex-col items-start gap-1 @3xl:col-start-3 @3xl:row-start-1">
        <Dica text={s.dica}>
          <span className={cn("inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium", SELO[s.variante])}>{s.rotulo}</span>
        </Dica>
        {p.situacao === "rejected" && p.motivos.length > 0 && (
          <Popover.Root>
            <Popover.Trigger className="text-left text-xs text-destructive hover:underline">{motivoRejeicao(p.motivos[0])}{p.motivos.length > 1 && ` +${p.motivos.length - 1}`}</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner sideOffset={4} className="z-50">
                <Popover.Popup className={cn(caixa, "flex w-80 flex-col gap-2 rounded-md p-3")}>
                  <p className="text-sm font-medium">Motivos da rejeição</p>
                  <ul className="flex flex-col gap-1">
                    {p.motivos.map((m, i) => <li key={i} className="text-sm text-destructive"><Dica text={m}><span>{motivoRejeicao(m)}</span></Dica></li>)}
                  </ul>
                  <a href={comercio} target="_blank" rel="noreferrer" className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-accent"><IconExternalLink className="size-4" />Abrir no Gerenciador de Comércio</a>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
      <div className="col-start-2 text-sm tabular-nums @3xl:col-start-4 @3xl:row-start-1">
        {preco ? (
          <span className="flex flex-wrap items-baseline gap-1.5"><span className="font-medium">{preco.atual}</span>{preco.cheio && <s className="text-xs text-muted-foreground"><span className="sr-only">Preço sem promoção:</span>{preco.cheio}</s>}</span>
        ) : <span className="text-muted-foreground">-<span className="sr-only">Sem preço</span></span>}
      </div>
      <div className="col-start-2 text-sm @3xl:col-start-5 @3xl:row-start-1">{est ?? <span className="text-muted-foreground">-<span className="sr-only">Estoque desconhecido</span></span>}</div>
    </li>
  );
}
