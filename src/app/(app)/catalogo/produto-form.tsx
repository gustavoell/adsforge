"use client";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { Dica } from "@/components/dica";
import { IconInfoCircle, IconPlus, IconX } from "@/components/icons/tabler";
import type { IdiomaProduto } from "@/lib/meta/catalogs";
import { cn } from "@/lib/utils";
import { criarProduto, editarProduto, lerIdiomas, salvarIdiomas, type Produto } from "./actions";
import {
  CONDICOES, ESTOQUES, FORM_VAZIO, formDeProduto, IDIOMAS, idiomaVazio, mudancasIdiomas, nomeIdioma, paramsProduto, validarIdiomas, validarProduto, type FormProduto,
} from "./detalhe-logica";
import { Campo, campo, type Ctx } from "./dialogos";

const MOEDAS = ["BRL", "USD", "EUR", "GBP", "MXN", "ARS", "CLP", "COP", "PEN"];
const colado = "inline-flex h-8 cursor-pointer items-center justify-center border border-input px-3 text-sm font-medium first:rounded-l-md last:rounded-r-md not-first:border-l-0 hover:bg-accent aria-checked:bg-accent aria-checked:text-accent-foreground";

function Secao({ titulo, extra, children }: { titulo: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2 text-sm font-semibold">{titulo}{extra}</h3>
      {children}
    </section>
  );
}

function Alternar<T extends string>({ aria, valor, opcoes, onChange }: { aria: string; valor: T; opcoes: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={aria} className="flex w-fit">
      {opcoes.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={valor === v} onClick={() => onChange(v)} className={colado}>{l}</button>)}
    </div>
  );
}

// Novo produto (sem `produto`) e Editar produto (só os campos alterados vão para a Meta)
export function ProdutoForm({ ctx, catalogo, produto, onClose, onFeito }: { ctx: Ctx; catalogo: string; produto?: Produto; onClose: () => void; onFeito: () => void }) {
  const [base] = useState(() => (produto ? formDeProduto(produto) : null));
  const [f, setF] = useState<FormProduto>(() => base ?? FORM_VAZIO);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof FormProduto) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  // idiomas: lidos da Meta ao abrir (edição); base = como estão lá
  const [idiomasBase, setIdiomasBase] = useState<IdiomaProduto[]>([]);
  const [idiomas, setIdiomas] = useState<IdiomaProduto[]>([]);
  const [lendoIdiomas, setLendoIdiomas] = useState(!!produto);
  const [erroIdiomas, setErroIdiomas] = useState<string | null>(null);
  const [aba, setAba] = useState<string | null>(null); // null = Padrão
  const [escolher, setEscolher] = useState(false);
  useEffect(() => {
    if (!produto) return;
    let vivo = true;
    void lerIdiomas({ ...ctx, productId: produto.id }).then(
      (r) => { if (!vivo) return; if (r.ok) { setIdiomasBase(r.items); setIdiomas(r.items); } else setErroIdiomas(r.error); },
      () => { if (vivo) setErroIdiomas("Não deu para ler os idiomas agora."); },
    ).finally(() => { if (vivo) setLendoIdiomas(false); });
    return () => { vivo = false; };
    // lê uma vez ao abrir o produto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mudaIdioma = (k: keyof IdiomaProduto) => (e: { target: { value: string } }) => setIdiomas((l) => l.map((i) => (i.codigo === aba ? { ...i, [k]: e.target.value } : i)));
  const atual = idiomas.find((i) => i.codigo === aba);
  const mudancas = mudancasIdiomas(idiomas, idiomasBase);
  const temIdiomas = mudancas.salvar.length + mudancas.remover.length > 0;

  const falta = validarProduto(f, !base) ?? validarIdiomas(idiomas);
  const params = paramsProduto(f, base ?? undefined);
  const nada = !!base && !Object.keys(params).length && !temIdiomas;

  const salvar = async () => {
    setBusy(true); setErro(null);
    try {
      const soIdiomas = !!base && !Object.keys(params).length;
      if (!soIdiomas) {
        const r = base ? await editarProduto({ ...ctx, productId: produto!.id, campos: params }) : await criarProduto({ ...ctx, campos: params });
        if (!r.ok) { setErro(r.error); return; }
      }
      if (temIdiomas) {
        const codigo = base ? base.codigo : String(params.retailer_id);
        const r = await salvarIdiomas({ ...ctx, codigo, ...mudancas });
        if (!r.ok) {
          if (soIdiomas) { setErro(r.error); return; }
          // o produto já foi gravado: fecha para não criar de novo
          toast.error(`Produto salvo, mas os idiomas não: ${r.error}`);
          onFeito(); onClose(); return;
        }
      }
      toast.success(base ? "Produto atualizado" : `Produto criado em ${catalogo}`);
      onFeito(); onClose();
    } catch {
      setErro("Falha inesperada ao falar com o servidor.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal bare open onClose={onClose} title={base ? `Editar ${produto!.name ?? produto!.id}` : `Novo produto em ${catalogo}`} className="sm:max-w-2xl"
      finishLabel={base ? "Salvar" : "Criar produto"} onFinish={() => void salvar()} finishDisabled={!!falta || nada} busy={busy} error={erro}>
      <div className="flex flex-col gap-6">
        <Secao titulo="Produto">
          <Campo rotulo="Nome *"><input data-autofocus value={f.nome} maxLength={200} onChange={set("nome")} className={campo} /></Campo>
          <Campo rotulo="Link da página *"><input value={f.link} onChange={set("link")} placeholder="https://" className={campo} /></Campo>
          <Campo rotulo="Descrição"><textarea value={f.descricao} maxLength={9999} onChange={set("descricao")} rows={3} className={cn(campo, "h-auto py-2")} /></Campo>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
            <Campo rotulo="Preço *"><input value={f.preco} inputMode="decimal" onChange={set("preco")} placeholder="0,00" className={campo} /></Campo>
            <Campo rotulo="Moeda"><Select aria-label="Moeda" className={campo} value={f.moeda} onChange={set("moeda")}>{[...new Set([f.moeda, ...MOEDAS])].map((m) => <option key={m} value={m}>{m}</option>)}</Select></Campo>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Marca"><input value={f.marca} maxLength={100} onChange={set("marca")} className={campo} /></Campo>
            <Campo rotulo="Preço promocional"><input value={f.promo} inputMode="decimal" onChange={set("promo")} placeholder="0,00" className={campo} /></Campo>
          </div>
          <Campo
            rotulo={<span className="inline-flex items-center gap-1.5">Código do produto
              <Dica text="Código que o pixel do site envia para este produto."><button type="button" aria-label="Sobre o código do produto" className="cursor-help text-muted-foreground"><IconInfoCircle className="size-3.5" /></button></Dica>
            </span>}
            dica={base ? "Para trocar o código, use Trocar código do produto no menu do produto." : "Vazio: o AdsForge gera um."}
          >
            <input value={f.codigo} maxLength={100} readOnly={!!base} onChange={set("codigo")} className={cn(campo, "font-mono", base && "opacity-70")} />
          </Campo>
        </Secao>

        <Secao titulo="Mídia">
          <Alternar aria="Tipo de mídia" valor={f.midia} opcoes={[["imagem", "Imagem"], ["video", "Vídeo"]]} onChange={(midia) => setF((x) => ({ ...x, midia }))} />
          {f.midia === "video" && <Campo rotulo="Link do vídeo"><input value={f.video} onChange={set("video")} placeholder="https://" className={campo} /></Campo>}
          <Campo rotulo="Link da imagem *" dica={f.midia === "video" ? "O Facebook exige imagem no produto, mesmo com vídeo." : undefined}>
            <input value={f.imagem} onChange={set("imagem")} placeholder="https://" className={campo} />
          </Campo>
        </Secao>

        {/* Idiomas: versões do produto no catálogo da Meta (Localized Catalog); Padrão = os campos acima */}
        <Secao titulo="Idiomas">
          <div role="tablist" aria-label="Idiomas" className="flex flex-wrap items-center gap-2">
            <button type="button" role="tab" aria-selected={aba === null} onClick={() => setAba(null)} className={cn(aba === null && "bg-accent", "inline-flex h-8 items-center rounded-md border border-input px-3 text-sm font-medium hover:bg-accent")}>Padrão</button>
            {idiomas.map((i) => (
              <span key={i.codigo} className={cn(aba === i.codigo && "bg-accent", "inline-flex h-8 items-center rounded-md border border-input text-sm font-medium")}>
                <button type="button" role="tab" aria-selected={aba === i.codigo} onClick={() => setAba(i.codigo)} className="h-full pr-1 pl-3">{nomeIdioma(i.codigo)}</button>
                <button type="button" aria-label={`Remover ${nomeIdioma(i.codigo)}`} onClick={() => { setIdiomas((l) => l.filter((x) => x.codigo !== i.codigo)); if (aba === i.codigo) setAba(null); }} className="grid size-7 place-items-center rounded-md hover:bg-accent"><IconX className="size-3.5" /></button>
              </span>
            ))}
            {escolher ? (
              <Select aria-label="Escolher idioma" className={cn(campo, "h-8 w-56")} value="" onChange={(e) => { const c = e.target.value; if (!c) return; setIdiomas((l) => [...l, idiomaVazio(c)]); setAba(c); setEscolher(false); }}>
                <option value="">Escolha o idioma</option>
                {IDIOMAS.filter(([c]) => !idiomas.some((i) => i.codigo === c)).map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </Select>
            ) : (
              <button type="button" disabled={lendoIdiomas} onClick={() => setEscolher(true)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input px-3 text-sm font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"><IconPlus className="size-4" />Idioma</button>
            )}
          </div>
          {lendoIdiomas && <p className="text-xs text-muted-foreground">Lendo idiomas no Facebook</p>}
          {erroIdiomas && <p role="alert" className="text-xs text-destructive">{erroIdiomas}</p>}
          {atual && (
            <div className="flex flex-col gap-4">
              <Campo rotulo={`Título em ${nomeIdioma(atual.codigo)}`}><input value={atual.titulo} maxLength={200} onChange={mudaIdioma("titulo")} placeholder={f.nome} className={campo} /></Campo>
              <Campo rotulo="Link da página"><input value={atual.link} onChange={mudaIdioma("link")} placeholder="https://" className={campo} /></Campo>
              <Campo rotulo="Descrição"><textarea value={atual.descricao} maxLength={9999} onChange={mudaIdioma("descricao")} rows={3} className={cn(campo, "h-auto py-2")} /></Campo>
              <Campo rotulo="Marca" dica="Preço e estoque não mudam por idioma (a Meta só aceita isso por país)."><input value={atual.marca} maxLength={100} onChange={mudaIdioma("marca")} className={campo} /></Campo>
            </div>
          )}
        </Secao>

        <Secao titulo="Mais">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Estoque"><Select aria-label="Estoque" className={campo} value={f.estoque} onChange={set("estoque")}>{ESTOQUES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Campo>
            <Campo rotulo="Condição"><Select aria-label="Condição" className={campo} value={f.condicao} onChange={set("condicao")}>{CONDICOES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Campo>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">Imagens adicionais</span>
            {f.extras.map((u, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={u} aria-label={`Imagem adicional ${i + 1}`} placeholder="https://" onChange={(e) => setF((x) => ({ ...x, extras: x.extras.map((v, j) => (j === i ? e.target.value : v)) }))} className={campo} />
                <button type="button" aria-label="Tirar esta imagem" onClick={() => setF((x) => ({ ...x, extras: x.extras.filter((_, j) => j !== i) }))} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-accent"><IconX className="size-4" /></button>
              </div>
            ))}
            {f.extras.length < 20 && <button type="button" onClick={() => setF((x) => ({ ...x, extras: [...x.extras, ""] }))} className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline"><IconPlus className="size-4" />Adicionar</button>}
          </div>
        </Secao>

        <p className="text-xs text-muted-foreground">
          {busy ? "Salvando no Facebook" : falta ?? (nada ? "Nada mudou" : base ? "Deixar vazio não apaga o valor que já está no Facebook." : "")}
        </p>
      </div>
    </Modal>
  );
}
