"use client";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Select } from "@/components/app/select";
import { Tip } from "@/components/tip";
import { IconExternalLink, IconInfoCircle, IconPhoto, IconPlayerPlay, IconPlus, IconRefresh, IconSearch, IconTrash } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campaigns";
import { IconDots } from "@/components/icons/tabler-catalog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { listProductsAction, type CatalogProduct } from "./actions";
import { CopyId } from "./catalog-view";
import { popoverBox } from "./column-filter";
import { productCount, productsState, availabilityLabel, noMatchMessage, rejectionReason, priceText, PRODUCT_STATUS_INFO, PRODUCT_STATUSES, type ProductStatus, type Variant } from "./detail-logic";
import { CreateProductSetDialog, BulkEditDialog, DeleteProductsDialog, commerceManagerUrl, ChangeRetailerIdDialog, ChangeImageDialog, type Ctx } from "./dialogs";
import { ProductForm } from "./product-form";

export const searchInputClass = "h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 pl-8 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
export const emptyBox = "flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const GRID = "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-x-3 @3xl:grid-cols-[1.5rem_minmax(0,1fr)_11rem_8.5rem_7rem_4.75rem]";
const checkboxClass = "size-[18px] shrink-0 cursor-pointer rounded-[4px] border-muted-foreground/60 accent-primary";
const item = "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground";
const BADGE: Record<Variant, string> = {
  success: "border-success/20 bg-success/8 text-success", destructive: "border-destructive/20 bg-destructive/8 text-destructive",
  warning: "border-warning/20 bg-warning/8 text-warning", muted: "border-border/60 bg-muted text-muted-foreground",
};

export function LoadError({ text: text, onRetry: onRetry, retrying: retrying }: { text: string; onRetry: () => void; retrying?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border p-4">
      <p role="alert" className="text-sm break-words">{text}</p>
      <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={onRetry} disabled={retrying}><IconRefresh className={cn(retrying && "animate-spin")} />Tentar de novo</Button>
    </div>
  );
}

export const ListSkeleton = () => <div aria-hidden className="flex flex-col gap-2">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted/50" />)}</div>;

// the reference's "Buscar": confirms on Enter or after a pause
export function useConfirmedSearch(initial: string, onConfirm: (v: string) => void) {
  const [q, setQ] = useState(initial);
  const lastConfirmed = useRef(initial);
  const confirm = (v: string) => { if (v.trim() !== lastConfirmed.current.trim()) { lastConfirmed.current = v; onConfirm(v.trim()); } };
  useEffect(() => { const t = setTimeout(() => confirm(q), 500); return () => clearTimeout(t); });
  return { q, setQ, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") confirm(q); } };
}

export const updateUrl = (m: Record<string, string | null>) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
  window.history.replaceState(null, "", `?${p}`);
};

type Dialog = { kind: "editar" | "codigo" | "excluir" | "massa" | "imagem" | "conjunto"; products: CatalogProduct[] } | null;

export function ProductsTab({ ctx, catalogName, bmId, total, isOwner, reloadKey, onLoaded, creating, onCreatingChange, onChanged }: {
  ctx: Ctx; catalogName: string; bmId: string | null; total: number | null; isOwner: boolean; reloadKey: number; onLoaded: (error?: string) => void;
  creating: boolean; onCreatingChange: (v: boolean) => void; onChanged: () => void;
}) {
  const initial = useSearchParams();
  const [confirmedQ, setConfirmedQ] = useState(initial.get("q") ?? "");
  const [status, setStatus] = useState<ProductStatus | "">(() => ((PRODUCT_STATUSES as string[]).includes(initial.get("situacao") ?? "") ? (initial.get("situacao") as ProductStatus) : ""));
  const b = useConfirmedSearch(confirmedQ, (v) => { setConfirmedQ(v); updateUrl({ q: v || null }); });
  const [items, setItems] = useState<CatalogProduct[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [readCount, setReadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog>(null);
  const [version, setVersion] = useState(0);
  const requestSeq = useRef(0);
  const filterActive = !!confirmedQ || !!status;

  useEffect(() => {
    const seq = ++requestSeq.current;
    void listProductsAction({ ...ctx, q: confirmedQ, status, after: null }).then(
      (r) => {
        if (seq !== requestSeq.current) return;
        setLoading(false);
        if (!r.ok) { setError(r.error); setItems([]); onLoaded(r.error); return; }
        setError(null); setItems(r.items); setAfter(r.after); setReadCount(r.readCount); setSel(new Set()); onLoaded();
      },
      () => { if (seq === requestSeq.current) { setLoading(false); setError("Não deu para ler os produtos deste catálogo agora."); onLoaded("Falha ao falar com o servidor."); } },
    );
    // onLoaded and ctx change on every parent render; loading only depends on the search, the status and Atualizar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmedQ, status, reloadKey, version]);

  const restart = () => { setLoading(true); setVersion((v) => v + 1); };
  const loadNext = async () => {
    if (!after || more.loading) return;
    setMore({ loading: true, error: null });
    try {
      const r = await listProductsAction({ ...ctx, q: confirmedQ, status, after });
      if (!r.ok) { setMore({ loading: false, error: r.error }); return; }
      setItems((x) => [...x, ...r.items.filter((p) => !x.some((y) => y.id === p.id))]); setAfter(r.after); setReadCount((n) => n + r.readCount);
      setMore({ loading: false, error: null });
    } catch {
      setMore({ loading: false, error: "Falha ao falar com o servidor." });
    }
  };
  const handleChanged = () => { onChanged(); restart(); };
  const clearFilters = () => { b.setQ(""); setConfirmedQ(""); setStatus(""); updateUrl({ q: null, situacao: null }); };
  const listState = productsState({ loaded: items.length, failed: !!error, loading, hasNext: !!after, filterActive });
  const checked = items.filter((p) => sel.has(p.id));
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (selectAllRef.current) selectAllRef.current.indeterminate = checked.length > 0 && checked.length < items.length; });
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const openDialog = (kind: NonNullable<Dialog>["kind"], products: CatalogProduct[]) => setDialog({ kind, products });

  return (
    <div className="flex flex-col gap-3">
      {isOwner && checked.length > 0 && (
        <div role="region" aria-label="Produtos marcados" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
          <span className="text-sm font-medium tabular-nums">{checked.length} {checked.length === 1 ? "selecionado" : "selecionados"}</span>
          <Tip text="A seleção vale só para os produtos já carregados. Use Carregar mais para marcar outros.">
            <button type="button" aria-label="Sobre a seleção" className="cursor-help text-muted-foreground"><IconInfoCircle className="size-4" /></button>
          </Tip>
          <Button variant="ghost" className="h-8 px-3" onClick={() => setSel(new Set())}>Limpar</Button>
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => openDialog("massa", checked)}><IconPencil />Editar</Button>
            <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => openDialog("imagem", checked)}><IconPhoto />Trocar imagem</Button>
            <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => openDialog("conjunto", checked)}><IconPlus />Criar conjunto</Button>
            <Button variant="outline" className="h-8 gap-1.5 px-3 text-destructive" onClick={() => openDialog("excluir", checked)}><IconTrash />Excluir</Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-auto sm:max-w-88 sm:flex-[1_1_14rem]">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={b.q} maxLength={200} onChange={(e) => b.setQ(e.target.value)} onKeyDown={b.onKeyDown} placeholder="Produto ou código" aria-label="Buscar produto pelo nome ou código" className={searchInputClass} />
        </label>
        <Select aria-label="Situação" className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30 sm:w-auto" value={status}
          onChange={(e) => { const v = e.target.value as ProductStatus | ""; setStatus(v); updateUrl({ situacao: v || null }); }}>
          <option value="">Situação: todas</option>
          {PRODUCT_STATUSES.map((s) => <option key={s} value={s}>{PRODUCT_STATUS_INFO[s].filter}</option>)}
        </Select>
        {listState === "lista" && <span className="text-xs text-muted-foreground tabular-nums sm:ml-auto">{productCount(items.length, filterActive ? null : total)}</span>}
      </div>

      {listState === "carregando" ? <ListSkeleton />
        : listState === "erro" ? <LoadError text={error || "Não deu para ler os produtos deste catálogo agora."} onRetry={restart} retrying={loading} />
        : listState === "vazio" ? (
          <div className={emptyBox}>
            <span>0 produtos neste catálogo</span>
            {isOwner && <Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => onCreatingChange(true)}><IconPlus />Novo produto</Button>}
          </div>
        ) : listState === "semAchado" || listState === "continuar" ? (
          <div className={emptyBox}>
            <span>{noMatchMessage({ q: confirmedQ, status: status, readCount: listState === "continuar" ? readCount : undefined })}</span>
            {listState === "continuar"
              ? <Button variant="outline" className="h-8 gap-1.5 px-3" disabled={more.loading} onClick={() => void loadNext()}>{more.loading && <IconRefresh className="animate-spin" />}Buscar nos próximos</Button>
              : <Button variant="outline" className="h-8 px-3" onClick={clearFilters}>Limpar filtros</Button>}
          </div>
        ) : (
          <div className="@container flex flex-col gap-3">
            <div className="rounded-lg border">
              <div className={cn(GRID, "items-center border-b px-3 py-2 text-xs font-medium text-muted-foreground")}>
                <span className="flex items-center">{isOwner && <input ref={selectAllRef} type="checkbox" className={checkboxClass} aria-label={`Marcar os ${items.length} produtos carregados`} checked={checked.length === items.length} onChange={() => setSel(checked.length === items.length ? new Set() : new Set(items.map((p) => p.id)))} />}</span>
                <span>Produto</span>
                <span className="hidden @3xl:block">Situação</span><span className="hidden @3xl:block">Preço</span><span className="hidden @3xl:block">Estoque</span>
                <span className="sr-only">Ações</span>
              </div>
              <ul aria-label="Produtos do catálogo" className="divide-y">
                {items.map((p) => <ProductRow key={p.id} p={p} isOwner={isOwner} selected={sel.has(p.id)} catalogId={ctx.catalogId} bmId={bmId} onToggle={() => toggle(p.id)} onOpenDialog={openDialog} />)}
              </ul>
            </div>
            {after && (
              <div className="flex flex-col items-center gap-2">
                {more.error && <p role="alert" className="text-sm text-destructive">{more.error}</p>}
                <Button variant="outline" className="h-8 gap-1.5 px-3" disabled={more.loading} onClick={() => void loadNext()}>{more.loading && <IconRefresh className="animate-spin" />}{more.error ? "Tentar de novo" : "Carregar mais"}</Button>
              </div>
            )}
          </div>
        )}

      {creating && <ProductForm ctx={ctx} catalog={catalogName} onClose={() => onCreatingChange(false)} onDone={handleChanged} />}
      {dialog?.kind === "editar" && <ProductForm ctx={ctx} catalog={catalogName} product={dialog.products[0]} onClose={() => setDialog(null)} onDone={handleChanged} />}
      {dialog?.kind === "codigo" && <ChangeRetailerIdDialog ctx={ctx} product={dialog.products[0]} onClose={() => setDialog(null)} onDone={handleChanged} />}
      {dialog?.kind === "excluir" && <DeleteProductsDialog ctx={ctx} products={dialog.products} onClose={() => setDialog(null)} onDone={handleChanged} />}
      {dialog?.kind === "massa" && <BulkEditDialog ctx={ctx} products={dialog.products} onClose={() => setDialog(null)} onDone={handleChanged} />}
      {dialog?.kind === "imagem" && <ChangeImageDialog ctx={ctx} products={dialog.products} onClose={() => setDialog(null)} onDone={handleChanged} />}
      {dialog?.kind === "conjunto" && <CreateProductSetDialog ctx={ctx} products={dialog.products} onClose={() => setDialog(null)} onDone={() => { setSel(new Set()); onChanged(); }} />}
    </div>
  );
}

function Thumbnail({ p }: { p: CatalogProduct }) {
  const [failed, setFailed] = useState(false);
  const noImage = !p.image_url || failed;
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted text-muted-foreground">
      {noImage ? (
        <Tip text={p.image_url ? "A imagem não carregou" : "Sem imagem"}><span className="grid place-items-center"><IconPhoto className="size-4" /></span></Tip>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- external catalog image, without Next optimization
        <img src={p.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />
      )}
      {p.video && (
        <Tip text="Produto com vídeo">
          <span className="absolute right-0.5 bottom-0.5 grid size-4 place-items-center rounded-full bg-black/75"><IconPlayerPlay className="size-2.5 text-white" /></span>
        </Tip>
      )}
    </span>
  );
}

function ProductRow({ p, isOwner, selected, catalogId, bmId, onToggle, onOpenDialog }: {
  p: CatalogProduct; isOwner: boolean; selected: boolean; catalogId: string; bmId: string | null; onToggle: () => void; onOpenDialog: (t: NonNullable<Dialog>["kind"], ps: CatalogProduct[]) => void;
}) {
  const name = p.name ?? p.id;
  const s = PRODUCT_STATUS_INFO[p.status];
  const price = priceText(p.price, p.sale_price);
  const availability = availabilityLabel(p.availability);
  const commerceUrl = p.status === "rejected" ? `https://business.facebook.com/commerce/catalogs/${catalogId}/products/rejected${bmId ? `?business_id=${bmId}` : ""}` : commerceManagerUrl(catalogId, bmId);
  const edit = () => isOwner && onOpenDialog("editar", [p]);
  return (
    <li
      className={cn(GRID, "cursor-pointer items-start gap-y-2 px-3 py-3 hover:bg-muted/40 @3xl:min-h-16 @3xl:items-center", selected && "bg-primary/5")}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button,a,input,[role=menu]") && !window.getSelection()?.toString()) edit(); }}
    >
      <span className="flex h-10 items-center">{isOwner && <input type="checkbox" className={checkboxClass} checked={selected} onChange={onToggle} aria-label={`Marcar ${name}`} />}</span>
      <div className="flex min-w-0 items-start gap-3">
        <Thumbnail p={p} />
        <div className="flex min-w-0 flex-col items-start gap-1">
          <button type="button" onClick={edit} className="text-left text-sm font-medium break-words hover:underline">{name}</button>
          {p.retailer_id && (
            <span className="flex items-center gap-1">
              <CopyId id={p.retailer_id} />
              <Tip text="Código do produto. Precisa ser igual ao que o pixel do site envia."><button type="button" aria-label="Sobre o código do produto" className="cursor-help text-muted-foreground"><IconInfoCircle className="size-3.5" /></button></Tip>
            </span>
          )}
        </div>
      </div>
      <div className="col-start-3 row-start-1 flex items-center justify-end gap-1 @3xl:col-start-6">
        {isOwner && <Button variant="ghost" size="icon" className="size-8" aria-label={`Editar ${name}`} onClick={edit}><IconPencil /></Button>}
        <Menu.Root>
          <Menu.Trigger aria-label={`Mais ações de ${name}`} className="grid size-8 cursor-pointer place-items-center rounded-md border border-input bg-background shadow-xs outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"><IconDots className="size-4" /></Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
              <Menu.Popup className={cn(popoverBox, "w-64 rounded-md p-1")}>
                {p.url && <Menu.LinkItem closeOnClick href={p.url} target="_blank" rel="noreferrer" className={item}><IconExternalLink className="size-4 text-muted-foreground" />Abrir página do produto</Menu.LinkItem>}
                <Menu.LinkItem closeOnClick href={commerceUrl} target="_blank" rel="noreferrer" className={item}><IconExternalLink className="size-4 text-muted-foreground" />Ver no Gerenciador de Comércio</Menu.LinkItem>
                {isOwner && <>
                  <Menu.Item onClick={() => onOpenDialog("codigo", [p])} className={item}><IconPencil className="size-4 text-muted-foreground" />Trocar código do produto</Menu.Item>
                  <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                  <Menu.Item onClick={() => onOpenDialog("excluir", [p])} className={cn(item, "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive")}><IconTrash className="size-4" />Excluir produto</Menu.Item>
                </>}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <div className="col-start-2 flex flex-col items-start gap-1 @3xl:col-start-3 @3xl:row-start-1">
        <Tip text={s.tip}>
          <span className={cn("inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium", BADGE[s.variant])}>{s.label}</span>
        </Tip>
        {p.status === "rejected" && p.reasons.length > 0 && (
          <Popover.Root>
            <Popover.Trigger className="text-left text-xs text-destructive hover:underline">{rejectionReason(p.reasons[0])}{p.reasons.length > 1 && ` +${p.reasons.length - 1}`}</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner sideOffset={4} className="z-50">
                <Popover.Popup className={cn(popoverBox, "flex w-80 flex-col gap-2 rounded-md p-3")}>
                  <p className="text-sm font-medium">Motivos da rejeição</p>
                  <ul className="flex flex-col gap-1">
                    {p.reasons.map((m, i) => <li key={i} className="text-sm text-destructive"><Tip text={m}><span>{rejectionReason(m)}</span></Tip></li>)}
                  </ul>
                  <a href={commerceUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 w-fit items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-accent"><IconExternalLink className="size-4" />Abrir no Gerenciador de Comércio</a>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        )}
      </div>
      <div className="col-start-2 text-sm tabular-nums @3xl:col-start-4 @3xl:row-start-1">
        {price ? (
          <span className="flex flex-wrap items-baseline gap-1.5"><span className="font-medium">{price.current}</span>{price.full && <s className="text-xs text-muted-foreground"><span className="sr-only">Preço sem promoção:</span>{price.full}</s>}</span>
        ) : <span className="text-muted-foreground">-<span className="sr-only">Sem preço</span></span>}
      </div>
      <div className="col-start-2 text-sm @3xl:col-start-5 @3xl:row-start-1">{availability ?? <span className="text-muted-foreground">-<span className="sr-only">Estoque desconhecido</span></span>}</div>
    </li>
  );
}
