"use client";
import { Menu } from "@base-ui/react/menu";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconExternalLink, IconLoader2, IconShoppingBag, IconTrash } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campaigns";
import { IconDots } from "@/components/icons/tabler-catalog";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button } from "@/components/ui/button";
import { MAX_CATALOG_NAME, validateCatalogName } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import {
  createProductSetAction, updateProductAction, deleteCatalogAction, deleteProductSetAction, deleteProductAction, renameCatalogAction, changeRetailerIdAction, type ProductSet, type CatalogProduct,
} from "./actions";
import { popoverBox } from "./column-filter";
import { CONDITION_OPTIONS, AVAILABILITY_OPTIONS, EMPTY_PRODUCT_FORM, productSetFilter, productParams, plural, validateProduct, type ProductFormValues } from "./detail-logic";

export type Ctx = { connectionId: string; catalogId: string };
export const fieldClass = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";
const item = "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground";
const MAX_BATCH = 50; // shortcut: one by one in the browser; above that, separate rounds
export const commerceManagerUrl = (id: string, bmId?: string | null) => `https://business.facebook.com/commerce/catalogs/${id}${bmId ? `?business_id=${bmId}` : ""}`;

export function Field({ label: label, children, hint: tip }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {tip && <span className="text-xs text-muted-foreground">{tip}</span>}
    </label>
  );
}

// ---- "Mais ações do catálogo" menu (list and detail) ----
export type CatalogAction = "renomear" | "compartilhar" | "excluir";

export function CatalogMenu({ name, id, bmId, isOwner, onOpen, onAction, className, aria }: {
  name: string; id: string; bmId?: string | null; isOwner: boolean; onOpen?: () => void; onAction: (a: CatalogAction) => void; className: string; aria?: string;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={aria ?? `Mais ações de ${name}`} className={className}><IconDots className="size-4" /></Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className={cn(popoverBox, onOpen ? "w-60" : "w-64", "rounded-md p-1")}>
            {onOpen && <Menu.Item onClick={onOpen} className={item}><IconShoppingBag className="size-4 shrink-0 text-muted-foreground" />Abrir</Menu.Item>}
            {isOwner && <Menu.Item onClick={() => onAction("renomear")} className={item}><IconPencil className="size-4 shrink-0 text-muted-foreground" />Renomear</Menu.Item>}
            {isOwner && <Menu.Item onClick={() => onAction("compartilhar")} className={item}><IconShare className="size-4 shrink-0 text-muted-foreground" />Compartilhar um pixel</Menu.Item>}
            <Menu.LinkItem closeOnClick href={commerceManagerUrl(id, bmId)} target="_blank" rel="noreferrer" className={item}>
              <IconExternalLink className="size-4 shrink-0 text-muted-foreground" />Abrir no Gerenciador de Comércio
            </Menu.LinkItem>
            {isOwner && <>
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              <Menu.Item onClick={() => onAction("excluir")} className={cn(item, "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive")}><IconTrash className="size-4 shrink-0" />Excluir catálogo</Menu.Item>
            </>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

// shared state of single-action dialogs: busy, error, call
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, ok: () => void) => {
    setBusy(true); setError(null);
    try {
      const r = await fn();
      // error without text = the dialog already showed the result on its own
      if (r.ok) ok(); else if (r.error) setError(r.error);
    } catch {
      setError("Falha inesperada ao falar com o servidor.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

const ProgressNote = ({ text }: { text: string }) => <p role="status" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><IconLoader2 className="size-4 animate-spin" />{text}</p>;

export function RenameCatalogDialog({ ctx, name: name, onClose, onDone: onDone }: { ctx: Ctx; name: string; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(name);
  const { busy, error, run } = useAction();
  const invalid = validateCatalogName(v);
  const save = () => run(() => renameCatalogAction({ ...ctx, name: v }), () => { toast.success("Catálogo renomeado"); onDone(); onClose(); });
  return (
    <Modal bare open onClose={onClose} title="Renomear catálogo" className="sm:max-w-md" finishLabel="Salvar" onFinish={() => void save()} finishDisabled={!!invalid || v.trim() === name.trim()} busy={busy} error={error}>
      <p className="mb-4 text-sm text-muted-foreground">Novo nome para o catálogo {name}.</p>
      <Field label="Nome"><input data-autofocus value={v} maxLength={MAX_CATALOG_NAME} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !invalid) void save(); }} className={fieldClass} /></Field>
      {busy && <ProgressNote text="Renomeando no Facebook" />}
    </Modal>
  );
}

export function DeleteCatalogDialog({ ctx, name: name, products: productCount, onClose, onDone: onDone }: { ctx: Ctx; name: string; products: number | null; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState("");
  const { busy, error, run } = useAction();
  const text = productCount ? `Os anúncios que usam este catálogo param de entregar e os ${productCount.toLocaleString("pt-BR")} produtos são apagados no Facebook. Não dá para desfazer.`
    : "Os anúncios que usam este catálogo param de entregar e o catálogo é apagado no Facebook. Não dá para desfazer.";
  return (
    <Modal bare alertDialog open onClose={onClose} title={`Excluir ${name}?`} className="sm:max-w-lg" finishLabel="Excluir catálogo" finishVariant="destructive" finishDisabled={v.trim() !== name.trim()} busy={busy} error={error}
      onFinish={() => void run(() => deleteCatalogAction({ ...ctx, confirmation: v }), () => { toast.success("Catálogo excluído"); onClose(); onDone(); })}>
      <p className="mb-4 text-sm text-muted-foreground">{text}</p>
      <Field label="Digite o nome do catálogo para confirmar"><input value={v} onChange={(e) => setV(e.target.value)} placeholder={name} className={fieldClass} /></Field>
      {busy && <ProgressNote text="Excluindo no Facebook" />}
    </Modal>
  );
}

export function DeleteProductSetDialog({ ctx, productSet: productSet, onClose, onDone: onDone }: { ctx: Ctx; productSet: ProductSet; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <Modal bare alertDialog open onClose={onClose} title={`Excluir ${productSet.name}?`} className="sm:max-w-lg" finishLabel="Excluir conjunto" finishVariant="destructive" busy={busy} error={error}
      onFinish={() => void run(() => deleteProductSetAction({ ...ctx, setId: productSet.id }), () => { toast.success("Conjunto excluído"); onClose(); onDone(); })}>
      <p className="text-sm text-muted-foreground">O conjunto sai do catálogo no Facebook. Não dá para desfazer.</p>
      {busy && <ProgressNote text="Excluindo no Facebook" />}
    </Modal>
  );
}

export function CreateProductSetDialog({ ctx, products: products, onClose, onDone: onDone }: { ctx: Ctx; products: CatalogProduct[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  const { filter, missingRetailerId } = productSetFilter(products);
  const n = filter.retailer_id.is_any.length;
  return (
    <Modal bare open onClose={onClose} title={`Criar conjunto com ${plural(products.length, "produto", "produtos")}`} className="sm:max-w-md" finishLabel="Criar conjunto" busy={busy} error={error}
      finishDisabled={!name.trim() || !n}
      onFinish={() => void run(() => createProductSetAction({ ...ctx, name, codigos: filter.retailer_id.is_any }), () => { toast.success(`Conjunto ${name.trim()} criado`); onClose(); onDone(); })}>
      <p className="sr-only">O conjunto nasce com os {products.length} produtos marcados.</p>
      <Field label="Nome do conjunto"><input data-autofocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className={fieldClass} /></Field>
      {missingRetailerId > 0 && <p className="mt-3 text-xs text-warning">{plural(missingRetailerId, "produto sem código fica", "produtos sem código ficam")} de fora: o conjunto usa o código do produto.</p>}
      {busy && <ProgressNote text="Criando no Facebook" />}
    </Modal>
  );
}

export function ChangeRetailerIdDialog({ ctx, product: product, onClose, onDone: onDone }: { ctx: Ctx; product: CatalogProduct; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState("");
  const [leftoverId, setLeftoverId] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const sameAsCurrent = !!v.trim() && v.trim() === product.retailer_id;
  if (leftoverId) {
    return (
      <Modal bare open onClose={() => { onDone(); onClose(); }} title="Trocar código do produto" className="sm:max-w-md" finishLabel="Excluir o antigo" busy={busy} error={error}
        onFinish={() => void run(() => deleteProductAction({ ...ctx, productId: product.id }), () => { toast.success("Código do produto trocado"); onDone(); onClose(); })}>
        <p className="text-sm">O produto foi recriado com o código {leftoverId}, mas o antigo continua no catálogo.</p>
      </Modal>
    );
  }
  return (
    <Modal bare open onClose={onClose} title="Trocar código do produto" className="sm:max-w-md" finishLabel="Recriar com o código novo" busy={busy} error={error} finishDisabled={!v.trim() || sameAsCurrent}
      onFinish={() => void run(async () => {
        const r = await changeRetailerIdAction({ ...ctx, productId: product.id, retailerId: v });
        if (r.ok && r.oldKept) setLeftoverId(v.trim());
        return r.ok && r.oldKept ? { ok: false, error: undefined } : r;
      }, () => { toast.success("Código do produto trocado"); onDone(); onClose(); })}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">O Facebook não deixa mudar o código: o produto é recriado com o código novo e o antigo é apagado.</p>
        <Field label="Código atual"><input readOnly value={product.retailer_id ?? ""} className={cn(fieldClass, "font-mono")} /></Field>
        <Field label="Código novo" hint={sameAsCurrent ? "O código novo é igual ao atual." : undefined}><input data-autofocus value={v} maxLength={100} onChange={(e) => setV(e.target.value)} className={cn(fieldClass, "font-mono")} /></Field>
        <p className="rounded-md border border-warning/20 bg-warning/8 p-3 text-xs text-warning">Conjuntos, anúncios e eventos do pixel ligados a este produto deixam de achá-lo.</p>
      </div>
      {busy && <ProgressNote text="Recriando no Facebook" />}
    </Modal>
  );
}

// ---- actions on several products, one by one, with progress and Parar ----
type Failure = { name: string; error: string };
function useBatch() {
  const [st, setSt] = useState<{ done: number; total: number; failures: Failure[]; running: boolean } | null>(null);
  const stopRequested = useRef(false);
  const runBatch = async (items: CatalogProduct[], fn: (p: CatalogProduct) => Promise<{ ok: boolean; error?: string }>) => {
    stopRequested.current = false;
    const failures: Failure[] = [];
    let done = 0;
    setSt({ done, total: items.length, failures, running: true });
    for (const p of items) {
      if (stopRequested.current) break;
      const r = await fn(p).catch(() => ({ ok: false, error: "Falha inesperada ao falar com o servidor." }));
      done++;
      if (!r.ok) failures.push({ name: p.name ?? p.id, error: r.error ?? "Falha ao falar com a Meta." });
      setSt({ done, total: items.length, failures: [...failures], running: true });
    }
    setSt({ done, total: items.length, failures, running: false });
    return { done, failures };
  };
  return { st, runBatch, stop: () => { stopRequested.current = true; } };
}

function BatchProgress({ st, verb, onStop }: { st: NonNullable<ReturnType<typeof useBatch>["st"]>; verb: string; onStop: () => void }) {
  return (
    <div className="mt-3 flex flex-col gap-2">
      {st.running && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <IconLoader2 className="size-4 animate-spin" />{verb} {Math.min(st.done + 1, st.total)} de {st.total} no Facebook
          <Button variant="outline" className="ml-auto h-7 px-2.5" onClick={onStop}>Parar</Button>
        </p>
      )}
      {!st.running && st.failures.length > 0 && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <p className="font-medium">Não deu certo em {plural(st.failures.length, "produto", "produtos")}</p>
          <ul className="mt-1 max-h-40 overflow-y-auto text-xs">{st.failures.map((f, i) => <li key={i} className="break-words">{f.name}: {f.error}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

const NameList = ({ products }: { products: CatalogProduct[] }) => (
  <div className="mb-3 text-sm">
    <p className="mb-1 text-xs font-medium text-muted-foreground">Produtos que serão excluídos</p>
    <ul className="list-disc pl-5">{products.slice(0, 5).map((p) => <li key={p.id} className="break-words">{p.name ?? p.id}</li>)}</ul>
    {products.length > 5 && <p className="text-xs text-muted-foreground">e mais {products.length - 5}</p>}
  </div>
);

export function DeleteProductsDialog({ ctx, products: products, onClose, onDone: onDone }: { ctx: Ctx; products: CatalogProduct[]; onClose: () => void; onDone: () => void }) {
  const targets = products.slice(0, MAX_BATCH);
  const { st, runBatch, stop } = useBatch();
  const single = targets.length === 1;
  const close = () => { if (st) onDone(); onClose(); };
  const execute = async () => {
    const r = await runBatch(targets, (p) => deleteProductAction({ ...ctx, productId: p.id }));
    const ok = r.done - r.failures.length;
    if (!r.failures.length) { toast.success(single ? "Produto excluído" : `${ok} produtos excluídos`); onDone(); onClose(); }
  };
  return (
    <Modal bare alertDialog open onClose={close} title={single ? `Excluir ${targets[0].name ?? targets[0].id}?` : `Excluir ${targets.length} produtos?`} className="sm:max-w-lg"
      finishLabel={st && !st.running ? "Fechar" : "Excluir"} finishVariant={st && !st.running ? undefined : "destructive"} onFinish={st && !st.running ? close : () => void execute()} busy={!!st?.running}>
      {!single && <NameList products={targets} />}
      <p className="text-sm text-muted-foreground">{single ? "O produto sai do catálogo no Facebook. Não dá para desfazer." : "Saem do catálogo no Facebook. Não dá para desfazer."}</p>
      {products.length > MAX_BATCH && <p className="mt-2 text-xs text-muted-foreground">Vão os primeiros {MAX_BATCH} nesta rodada.</p>}
      {st && <BatchProgress st={st} verb="Excluindo" onStop={stop} />}
    </Modal>
  );
}

const NO_CHANGE: ProductFormValues = { ...EMPTY_PRODUCT_FORM, currency: "", availability: "", condition: "" };
// the products' common value, or null if they differ
const commonValue = (ps: CatalogProduct[], f: (p: CatalogProduct) => string | undefined) => { const v = new Set(ps.map((p) => f(p) ?? "")); return v.size === 1 ? [...v][0] : null; };

export function BulkEditDialog({ ctx, products: products, onClose, onDone: onDone }: { ctx: Ctx; products: CatalogProduct[]; onClose: () => void; onDone: () => void }) {
  const targets = products.slice(0, MAX_BATCH);
  const [f, setF] = useState<ProductFormValues>(NO_CHANGE);
  const [sameNameConfirmed, setSameNameConfirmed] = useState(false);
  const { st, runBatch, stop } = useBatch();
  const currency = commonValue(targets, (p) => p.currency);
  const form = { ...f, currency: currency ?? "" };
  const params = productParams(form, NO_CHANGE);
  delete params.currency; // the currency is only sent along with the price
  if (params.price !== undefined || params.sale_price !== undefined) params.currency = currency;
  const n = Object.keys(params).filter((k) => k !== "currency").length;
  const error = validateProduct(form, false);
  const set = (k: keyof ProductFormValues) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const close = () => { if (st) onDone(); onClose(); };
  const ph = (v: string | null) => (v === null ? "Valores diferentes" : v || "Não mudar");
  const tag = (k: keyof ProductFormValues) => (f[k] as string).trim() ? <span className="ml-2 rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">Alterado</span> : null;
  const execute = async () => {
    const r = await runBatch(targets, (p) => updateProductAction({ ...ctx, productId: p.id, fields: params }));
    if (!r.failures.length) { toast.success(`${r.done} produtos atualizados`); onDone(); onClose(); }
  };
  return (
    <Modal bare open onClose={close} title={`Editar ${targets.length} produtos`} className="sm:max-w-xl" busy={!!st?.running}
      finishLabel={st && !st.running ? "Fechar" : `Aplicar em ${targets.length} produtos`} onFinish={st && !st.running ? close : () => void execute()}
      finishDisabled={!st && (!n || !!error || (!!params.name && !sameNameConfirmed))}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">Só os campos que você mudar são aplicados.</p>
        <Field label={<>Nome{tag("name")}</>}><input value={f.name} onChange={set("name")} placeholder={ph(commonValue(targets, (p) => p.name))} className={fieldClass} /></Field>
        {!!params.name && (
          <label className="flex items-center gap-2 text-xs text-warning"><input type="checkbox" checked={sameNameConfirmed} onChange={(e) => setSameNameConfirmed(e.target.checked)} className="accent-primary" />Os {targets.length} produtos vão ficar com o mesmo nome. Aplicar o mesmo nome</label>
        )}
        <Field label={<>Link da página{tag("link")}</>}><input value={f.link} onChange={set("link")} placeholder={ph(commonValue(targets, (p) => p.url))} className={fieldClass} /></Field>
        <Field label={<>Descrição{tag("description")}</>}><input value={f.description} onChange={set("description")} placeholder={ph(commonValue(targets, (p) => p.description))} className={fieldClass} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={<>Preço{tag("price")}</>} hint={currency === null ? "Moedas diferentes" : currency}><input disabled={currency === null} value={f.price} onChange={set("price")} inputMode="decimal" placeholder={ph(commonValue(targets, (p) => p.price))} className={fieldClass} /></Field>
          <Field label={<>Preço promocional{tag("promo")}</>}><input disabled={currency === null} value={f.promo} onChange={set("promo")} inputMode="decimal" placeholder={ph(commonValue(targets, (p) => p.sale_price))} className={fieldClass} /></Field>
          <Field label={<>Marca{tag("brand")}</>}><input value={f.brand} onChange={set("brand")} placeholder={ph(commonValue(targets, (p) => p.brand))} className={fieldClass} /></Field>
          <Field label={<>Estoque{tag("availability")}</>}>
            <Select aria-label="Estoque" className={fieldClass} value={f.availability} onChange={set("availability")}><option value="">Não mudar</option>{AVAILABILITY_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </Field>
          <Field label={<>Condição{tag("condition")}</>}>
            <Select aria-label="Condição" className={fieldClass} value={f.condition} onChange={set("condition")}><option value="">Não mudar</option>{CONDITION_OPTIONS.filter(([v]) => v).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">{n ? `${plural(n, "campo alterado", "campos alterados")}` : "Nada mudou"}{error && ` · ${error}`}</p>
      </div>
      {st && <BatchProgress st={st} verb="Salvando" onStop={stop} />}
    </Modal>
  );
}

export function ChangeImageDialog({ ctx, products: products, onClose, onDone: onDone }: { ctx: Ctx; products: CatalogProduct[]; onClose: () => void; onDone: () => void }) {
  const targets = products.slice(0, MAX_BATCH);
  const [url, setUrl] = useState("");
  const { st, runBatch, stop } = useBatch();
  const error = url.trim() ? validateProduct({ ...NO_CHANGE, image: url }, false) : null;
  const close = () => { if (st) onDone(); onClose(); };
  const execute = async () => {
    const r = await runBatch(targets, (p) => updateProductAction({ ...ctx, productId: p.id, fields: { image_url: url.trim() } }));
    if (!r.failures.length) { toast.success(`Imagem trocada em ${plural(r.done, "produto", "produtos")}`); onDone(); onClose(); }
  };
  return (
    <Modal bare open onClose={close} title={`Trocar a imagem de ${plural(targets.length, "produto", "produtos")}`} className="sm:max-w-md" busy={!!st?.running}
      finishLabel={st && !st.running ? "Fechar" : `Aplicar em ${plural(targets.length, "produto", "produtos")}`} onFinish={st && !st.running ? close : () => void execute()}
      finishDisabled={!st && (!url.trim() || !!error)}>
      <Field label="Imagem nova" hint={error ?? "Link da imagem (http ou https)."}><input data-autofocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className={fieldClass} /></Field>
      {st && <BatchProgress st={st} verb="Trocando" onStop={stop} />}
    </Modal>
  );
}
