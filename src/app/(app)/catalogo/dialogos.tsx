"use client";
import { Menu } from "@base-ui/react/menu";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconExternalLink, IconLoader2, IconShoppingBag, IconTrash } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campanhas";
import { IconDots } from "@/components/icons/tabler-catalogo";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button } from "@/components/ui/button";
import { MAX_NOME_CATALOGO, validarNomeCatalogo } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import {
  criarConjunto, editarProduto, excluirCatalogo, excluirConjunto, excluirProduto, renomearCatalogo, trocarCodigo, type Conjunto, type Produto,
} from "./actions";
import { caixa } from "./coluna-filtro";
import { CONDICOES, ESTOQUES, FORM_VAZIO, filtroConjunto, paramsProduto, plural, validarProduto, type FormProduto } from "./detalhe-logica";

export type Ctx = { connectionId: string; catalogId: string };
export const campo = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";
const item = "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground";
const MAX_LOTE = 50; // shortcut: um a um no navegador; acima disso, rodadas separadas
export const gerenciador = (id: string, bmId?: string | null) => `https://business.facebook.com/commerce/catalogs/${id}${bmId ? `?business_id=${bmId}` : ""}`;

export function Campo({ rotulo, children, dica }: { rotulo: ReactNode; children: ReactNode; dica?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{rotulo}</span>
      {children}
      {dica && <span className="text-xs text-muted-foreground">{dica}</span>}
    </label>
  );
}

// ---- menu "Mais ações do catálogo" (lista e detalhe) ----
export type AcaoCatalogo = "renomear" | "compartilhar" | "excluir";

export function MenuCatalogo({ nome, id, bmId, dono, onAbrir, onAcao, className, aria }: {
  nome: string; id: string; bmId?: string | null; dono: boolean; onAbrir?: () => void; onAcao: (a: AcaoCatalogo) => void; className: string; aria?: string;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={aria ?? `Mais ações de ${nome}`} className={className}><IconDots className="size-4" /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(caixa, onAbrir ? "w-60" : "w-64", "rounded-md p-1")}>
            {onAbrir && <Menu.Item onClick={onAbrir} className={item}><IconShoppingBag className="size-4 shrink-0 text-muted-foreground" />Abrir</Menu.Item>}
            {dono && <Menu.Item onClick={() => onAcao("renomear")} className={item}><IconPencil className="size-4 shrink-0 text-muted-foreground" />Renomear</Menu.Item>}
            {dono && <Menu.Item onClick={() => onAcao("compartilhar")} className={item}><IconShare className="size-4 shrink-0 text-muted-foreground" />Compartilhar um pixel</Menu.Item>}
            <Menu.LinkItem closeOnClick href={gerenciador(id, bmId)} target="_blank" rel="noreferrer" className={item}>
              <IconExternalLink className="size-4 shrink-0 text-muted-foreground" />Abrir no Gerenciador de Comércio
            </Menu.LinkItem>
            {dono && <>
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              <Menu.Item onClick={() => onAcao("excluir")} className={cn(item, "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive")}><IconTrash className="size-4 shrink-0" />Excluir catálogo</Menu.Item>
            </>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

// estado comum das janelas de uma ação só: ocupado, erro, chamada
function useAcao() {
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, ok: () => void) => {
    setBusy(true); setErro(null);
    try {
      const r = await fn();
      // erro sem texto = a janela já mostrou o resultado por conta própria
      if (r.ok) ok(); else if (r.error) setErro(r.error);
    } catch {
      setErro("Falha inesperada ao falar com o servidor.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, erro, run };
}

const Andamento = ({ texto }: { texto: string }) => <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><IconLoader2 className="size-4 animate-spin" />{texto}</p>;

export function RenomearCatalogo({ ctx, nome, onClose, onFeito }: { ctx: Ctx; nome: string; onClose: () => void; onFeito: () => void }) {
  const [v, setV] = useState(nome);
  const { busy, erro, run } = useAcao();
  const invalido = validarNomeCatalogo(v);
  const salvar = () => run(() => renomearCatalogo({ ...ctx, name: v }), () => { toast.success("Catálogo renomeado"); onFeito(); onClose(); });
  return (
    <Modal bare open onClose={onClose} title="Renomear catálogo" className="sm:max-w-md" finishLabel="Salvar" onFinish={() => void salvar()} finishDisabled={!!invalido || v.trim() === nome.trim()} busy={busy} error={erro}>
      <p className="mb-4 text-sm text-muted-foreground">Novo nome para o catálogo {nome}.</p>
      <Campo rotulo="Nome"><input data-autofocus value={v} maxLength={MAX_NOME_CATALOGO} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !invalido) void salvar(); }} className={campo} /></Campo>
      {busy && <Andamento texto="Renomeando no Facebook" />}
    </Modal>
  );
}

export function ExcluirCatalogo({ ctx, nome, produtos, onClose, onFeito }: { ctx: Ctx; nome: string; produtos: number | null; onClose: () => void; onFeito: () => void }) {
  const [v, setV] = useState("");
  const { busy, erro, run } = useAcao();
  const texto = produtos ? `Os anúncios que usam este catálogo param de entregar e os ${produtos.toLocaleString("pt-BR")} produtos são apagados no Facebook. Não dá para desfazer.`
    : "Os anúncios que usam este catálogo param de entregar e o catálogo é apagado no Facebook. Não dá para desfazer.";
  return (
    <Modal bare alerta open onClose={onClose} title={`Excluir ${nome}?`} className="sm:max-w-lg" finishLabel="Excluir catálogo" finishVariant="destructive" finishDisabled={v.trim() !== nome.trim()} busy={busy} error={erro}
      onFinish={() => void run(() => excluirCatalogo({ ...ctx, confirmacao: v }), () => { toast.success("Catálogo excluído"); onClose(); onFeito(); })}>
      <p className="mb-4 text-sm text-muted-foreground">{texto}</p>
      <Campo rotulo="Digite o nome do catálogo para confirmar"><input value={v} onChange={(e) => setV(e.target.value)} placeholder={nome} className={campo} /></Campo>
      {busy && <Andamento texto="Excluindo no Facebook" />}
    </Modal>
  );
}

export function ExcluirConjunto({ ctx, conjunto, onClose, onFeito }: { ctx: Ctx; conjunto: Conjunto; onClose: () => void; onFeito: () => void }) {
  const { busy, erro, run } = useAcao();
  return (
    <Modal bare alerta open onClose={onClose} title={`Excluir ${conjunto.name}?`} className="sm:max-w-lg" finishLabel="Excluir conjunto" finishVariant="destructive" busy={busy} error={erro}
      onFinish={() => void run(() => excluirConjunto({ ...ctx, setId: conjunto.id }), () => { toast.success("Conjunto excluído"); onClose(); onFeito(); })}>
      <p className="text-sm text-muted-foreground">O conjunto sai do catálogo no Facebook. Não dá para desfazer.</p>
      {busy && <Andamento texto="Excluindo no Facebook" />}
    </Modal>
  );
}

export function CriarConjunto({ ctx, produtos, onClose, onFeito }: { ctx: Ctx; produtos: Produto[]; onClose: () => void; onFeito: () => void }) {
  const [nome, setNome] = useState("");
  const { busy, erro, run } = useAcao();
  const { filter, semCodigo } = filtroConjunto(produtos);
  const n = filter.retailer_id.is_any.length;
  return (
    <Modal bare open onClose={onClose} title={`Criar conjunto com ${plural(produtos.length, "produto", "produtos")}`} className="sm:max-w-md" finishLabel="Criar conjunto" busy={busy} error={erro}
      finishDisabled={!nome.trim() || !n}
      onFinish={() => void run(() => criarConjunto({ ...ctx, name: nome, codigos: filter.retailer_id.is_any }), () => { toast.success(`Conjunto ${nome.trim()} criado`); onClose(); onFeito(); })}>
      <p className="sr-only">O conjunto nasce com os {produtos.length} produtos marcados.</p>
      <Campo rotulo="Nome do conjunto"><input data-autofocus value={nome} maxLength={200} onChange={(e) => setNome(e.target.value)} className={campo} /></Campo>
      {semCodigo > 0 && <p className="mt-3 text-xs text-[#fbbf24]">{plural(semCodigo, "produto sem código fica", "produtos sem código ficam")} de fora: o conjunto usa o código do produto.</p>}
      {busy && <Andamento texto="Criando no Facebook" />}
    </Modal>
  );
}

export function TrocarCodigo({ ctx, produto, onClose, onFeito }: { ctx: Ctx; produto: Produto; onClose: () => void; onFeito: () => void }) {
  const [v, setV] = useState("");
  const [sobrou, setSobrou] = useState<string | null>(null);
  const { busy, erro, run } = useAcao();
  const igual = !!v.trim() && v.trim() === produto.retailer_id;
  if (sobrou) {
    return (
      <Modal bare open onClose={() => { onFeito(); onClose(); }} title="Trocar código do produto" className="sm:max-w-md" finishLabel="Excluir o antigo" busy={busy} error={erro}
        onFinish={() => void run(() => excluirProduto({ ...ctx, productId: produto.id }), () => { toast.success("Código do produto trocado"); onFeito(); onClose(); })}>
        <p className="text-sm">O produto foi recriado com o código {sobrou}, mas o antigo continua no catálogo.</p>
      </Modal>
    );
  }
  return (
    <Modal bare open onClose={onClose} title="Trocar código do produto" className="sm:max-w-md" finishLabel="Recriar com o código novo" busy={busy} error={erro} finishDisabled={!v.trim() || igual}
      onFinish={() => void run(async () => {
        const r = await trocarCodigo({ ...ctx, productId: produto.id, codigo: v });
        if (r.ok && r.antigoFicou) setSobrou(v.trim());
        return r.ok && r.antigoFicou ? { ok: false, error: undefined } : r;
      }, () => { toast.success("Código do produto trocado"); onFeito(); onClose(); })}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">O Facebook não deixa mudar o código: o produto é recriado com o código novo e o antigo é apagado.</p>
        <Campo rotulo="Código atual"><input readOnly value={produto.retailer_id ?? ""} className={cn(campo, "font-mono")} /></Campo>
        <Campo rotulo="Código novo" dica={igual ? "O código novo é igual ao atual." : undefined}><input data-autofocus value={v} maxLength={100} onChange={(e) => setV(e.target.value)} className={cn(campo, "font-mono")} /></Campo>
        <p className="rounded-md border border-[#fabe23]/20 bg-[#ffbf26]/8 p-3 text-xs text-[#fbbf24]">Conjuntos, anúncios e eventos do pixel ligados a este produto deixam de achá-lo.</p>
      </div>
      {busy && <Andamento texto="Recriando no Facebook" />}
    </Modal>
  );
}

// ---- ações em vários produtos, um a um, com andamento e Parar ----
type Falha = { nome: string; erro: string };
function useLote() {
  const [st, setSt] = useState<{ feitos: number; total: number; falhas: Falha[]; rodando: boolean } | null>(null);
  const parar = useRef(false);
  const rodar = async (itens: Produto[], fn: (p: Produto) => Promise<{ ok: boolean; error?: string }>) => {
    parar.current = false;
    const falhas: Falha[] = [];
    let feitos = 0;
    setSt({ feitos, total: itens.length, falhas, rodando: true });
    for (const p of itens) {
      if (parar.current) break;
      const r = await fn(p).catch(() => ({ ok: false, error: "Falha inesperada ao falar com o servidor." }));
      feitos++;
      if (!r.ok) falhas.push({ nome: p.name ?? p.id, erro: r.error ?? "Falha ao falar com a Meta." });
      setSt({ feitos, total: itens.length, falhas: [...falhas], rodando: true });
    }
    setSt({ feitos, total: itens.length, falhas, rodando: false });
    return { feitos, falhas };
  };
  return { st, rodar, parar: () => { parar.current = true; } };
}

function Progresso({ st, verbo, onParar }: { st: NonNullable<ReturnType<typeof useLote>["st"]>; verbo: string; onParar: () => void }) {
  return (
    <div className="mt-3 flex flex-col gap-2">
      {st.rodando && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <IconLoader2 className="size-4 animate-spin" />{verbo} {Math.min(st.feitos + 1, st.total)} de {st.total} no Facebook
          <Button variant="outline" className="ml-auto h-7 px-2.5" onClick={onParar}>Parar</Button>
        </p>
      )}
      {!st.rodando && st.falhas.length > 0 && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <p className="font-medium">Não deu certo em {plural(st.falhas.length, "produto", "produtos")}</p>
          <ul className="mt-1 max-h-40 overflow-y-auto text-xs">{st.falhas.map((f, i) => <li key={i} className="break-words">{f.nome}: {f.erro}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

const ListaNomes = ({ produtos }: { produtos: Produto[] }) => (
  <div className="mb-3 text-sm">
    <p className="mb-1 text-xs font-medium text-muted-foreground">Produtos que serão excluídos</p>
    <ul className="list-disc pl-5">{produtos.slice(0, 5).map((p) => <li key={p.id} className="break-words">{p.name ?? p.id}</li>)}</ul>
    {produtos.length > 5 && <p className="text-xs text-muted-foreground">e mais {produtos.length - 5}</p>}
  </div>
);

export function ExcluirProdutos({ ctx, produtos, onClose, onFeito }: { ctx: Ctx; produtos: Produto[]; onClose: () => void; onFeito: () => void }) {
  const alvo = produtos.slice(0, MAX_LOTE);
  const { st, rodar, parar } = useLote();
  const um = alvo.length === 1;
  const fechar = () => { if (st) onFeito(); onClose(); };
  const executar = async () => {
    const r = await rodar(alvo, (p) => excluirProduto({ ...ctx, productId: p.id }));
    const ok = r.feitos - r.falhas.length;
    if (!r.falhas.length) { toast.success(um ? "Produto excluído" : `${ok} produtos excluídos`); onFeito(); onClose(); }
  };
  return (
    <Modal bare alerta open onClose={fechar} title={um ? `Excluir ${alvo[0].name ?? alvo[0].id}?` : `Excluir ${alvo.length} produtos?`} className="sm:max-w-lg"
      finishLabel={st && !st.rodando ? "Fechar" : "Excluir"} finishVariant={st && !st.rodando ? undefined : "destructive"} onFinish={st && !st.rodando ? fechar : () => void executar()} busy={!!st?.rodando}>
      {!um && <ListaNomes produtos={alvo} />}
      <p className="text-sm text-muted-foreground">{um ? "O produto sai do catálogo no Facebook. Não dá para desfazer." : "Saem do catálogo no Facebook. Não dá para desfazer."}</p>
      {produtos.length > MAX_LOTE && <p className="mt-2 text-xs text-muted-foreground">Vão os primeiros {MAX_LOTE} nesta rodada.</p>}
      {st && <Progresso st={st} verbo="Excluindo" onParar={parar} />}
    </Modal>
  );
}

const SEM_MUDAR: FormProduto = { ...FORM_VAZIO, moeda: "", estoque: "", condicao: "" };
// valor comum dos produtos ou null se diferem
const comum = (ps: Produto[], f: (p: Produto) => string | undefined) => { const v = new Set(ps.map((p) => f(p) ?? "")); return v.size === 1 ? [...v][0] : null; };

export function EditarEmMassa({ ctx, produtos, onClose, onFeito }: { ctx: Ctx; produtos: Produto[]; onClose: () => void; onFeito: () => void }) {
  const alvo = produtos.slice(0, MAX_LOTE);
  const [f, setF] = useState<FormProduto>(SEM_MUDAR);
  const [mesmoNome, setMesmoNome] = useState(false);
  const { st, rodar, parar } = useLote();
  const moeda = comum(alvo, (p) => p.currency);
  const form = { ...f, moeda: moeda ?? "" };
  const params = paramsProduto(form, SEM_MUDAR);
  delete params.currency; // a moeda só vai junto com o preço
  if (params.price !== undefined || params.sale_price !== undefined) params.currency = moeda;
  const n = Object.keys(params).filter((k) => k !== "currency").length;
  const erro = validarProduto(form, false);
  const set = (k: keyof FormProduto) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const fechar = () => { if (st) onFeito(); onClose(); };
  const ph = (v: string | null) => (v === null ? "Valores diferentes" : v || "Não mudar");
  const tag = (k: keyof FormProduto) => (f[k] as string).trim() ? <span className="ml-2 rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">Alterado</span> : null;
  const executar = async () => {
    const r = await rodar(alvo, (p) => editarProduto({ ...ctx, productId: p.id, campos: params }));
    if (!r.falhas.length) { toast.success(`${r.feitos} produtos atualizados`); onFeito(); onClose(); }
  };
  return (
    <Modal bare open onClose={fechar} title={`Editar ${alvo.length} produtos`} className="sm:max-w-xl" busy={!!st?.rodando}
      finishLabel={st && !st.rodando ? "Fechar" : `Aplicar em ${alvo.length} produtos`} onFinish={st && !st.rodando ? fechar : () => void executar()}
      finishDisabled={!st && (!n || !!erro || (!!params.name && !mesmoNome))}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">Só os campos que você mudar são aplicados.</p>
        <Campo rotulo={<>Nome{tag("nome")}</>}><input value={f.nome} onChange={set("nome")} placeholder={ph(comum(alvo, (p) => p.name))} className={campo} /></Campo>
        {!!params.name && (
          <label className="flex items-center gap-2 text-xs text-[#fbbf24]"><input type="checkbox" checked={mesmoNome} onChange={(e) => setMesmoNome(e.target.checked)} className="accent-primary" />Os {alvo.length} produtos vão ficar com o mesmo nome. Aplicar o mesmo nome</label>
        )}
        <Campo rotulo={<>Link da página{tag("link")}</>}><input value={f.link} onChange={set("link")} placeholder={ph(comum(alvo, (p) => p.url))} className={campo} /></Campo>
        <Campo rotulo={<>Descrição{tag("descricao")}</>}><input value={f.descricao} onChange={set("descricao")} placeholder={ph(comum(alvo, (p) => p.description))} className={campo} /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo={<>Preço{tag("preco")}</>} dica={moeda === null ? "Moedas diferentes" : moeda}><input disabled={moeda === null} value={f.preco} onChange={set("preco")} inputMode="decimal" placeholder={ph(comum(alvo, (p) => p.price))} className={campo} /></Campo>
          <Campo rotulo={<>Preço promocional{tag("promo")}</>}><input disabled={moeda === null} value={f.promo} onChange={set("promo")} inputMode="decimal" placeholder={ph(comum(alvo, (p) => p.sale_price))} className={campo} /></Campo>
          <Campo rotulo={<>Marca{tag("marca")}</>}><input value={f.marca} onChange={set("marca")} placeholder={ph(comum(alvo, (p) => p.brand))} className={campo} /></Campo>
          <Campo rotulo={<>Estoque{tag("estoque")}</>}>
            <Select aria-label="Estoque" className={campo} value={f.estoque} onChange={set("estoque")}><option value="">Não mudar</option>{ESTOQUES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </Campo>
          <Campo rotulo={<>Condição{tag("condicao")}</>}>
            <Select aria-label="Condição" className={campo} value={f.condicao} onChange={set("condicao")}><option value="">Não mudar</option>{CONDICOES.filter(([v]) => v).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </Campo>
        </div>
        <p className="text-xs text-muted-foreground">{n ? `${plural(n, "campo alterado", "campos alterados")}` : "Nada mudou"}{erro && ` · ${erro}`}</p>
      </div>
      {st && <Progresso st={st} verbo="Salvando" onParar={parar} />}
    </Modal>
  );
}

export function TrocarImagem({ ctx, produtos, onClose, onFeito }: { ctx: Ctx; produtos: Produto[]; onClose: () => void; onFeito: () => void }) {
  const alvo = produtos.slice(0, MAX_LOTE);
  const [url, setUrl] = useState("");
  const { st, rodar, parar } = useLote();
  const erro = url.trim() ? validarProduto({ ...SEM_MUDAR, imagem: url }, false) : null;
  const fechar = () => { if (st) onFeito(); onClose(); };
  const executar = async () => {
    const r = await rodar(alvo, (p) => editarProduto({ ...ctx, productId: p.id, campos: { image_url: url.trim() } }));
    if (!r.falhas.length) { toast.success(`Imagem trocada em ${plural(r.feitos, "produto", "produtos")}`); onFeito(); onClose(); }
  };
  return (
    <Modal bare open onClose={fechar} title={`Trocar a imagem de ${plural(alvo.length, "produto", "produtos")}`} className="sm:max-w-md" busy={!!st?.rodando}
      finishLabel={st && !st.rodando ? "Fechar" : `Aplicar em ${plural(alvo.length, "produto", "produtos")}`} onFinish={st && !st.rodando ? fechar : () => void executar()}
      finishDisabled={!st && (!url.trim() || !!erro)}>
      <Campo rotulo="Imagem nova" dica={erro ?? "Link da imagem (http ou https)."}><input data-autofocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className={campo} /></Campo>
      {st && <Progresso st={st} verbo="Trocando" onParar={parar} />}
    </Modal>
  );
}
