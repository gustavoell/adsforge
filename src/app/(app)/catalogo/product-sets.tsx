"use client";
import { useEffect, useRef, useState } from "react";
import { Tip } from "@/components/tip";
import { IconPlus, IconSearch, IconTrash } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { listProductSetsAction, type ProductSet, type ReadResult } from "./actions";
import { CopyId } from "./catalog-view";
import { plural, emptyCount } from "./detail-logic";
import { DeleteProductSetDialog, type Ctx } from "./dialogs";
import { searchInputClass, emptyBox, LoadError, ListSkeleton } from "./products";

// loads the tab on open and on every Atualizar; reports the result to the parent (tab counter and "Atualizado há")
export function useLoader<T>(load: () => Promise<ReadResult<{ items: T[] }>>, reloadKey: number, onLoaded: (error?: string, n?: number) => void, fallbackError: string) {
  const [st, setSt] = useState<{ items: T[] | null; error: string | null; loading: boolean }>({ items: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  const requestSeq = useRef(0);
  useEffect(() => {
    const seq = ++requestSeq.current;
    void load().then(
      (r) => {
        if (seq !== requestSeq.current) return;
        if (r.ok) { setSt({ items: r.items, error: null, loading: false }); onLoaded(undefined, r.items.length); } else { setSt({ items: null, error: r.error, loading: false }); onLoaded(r.error); }
      },
      () => { if (seq === requestSeq.current) { setSt({ items: null, error: fallbackError, loading: false }); onLoaded(fallbackError); } },
    );
    // load/onLoaded change on every parent render: loading only depends on Atualizar and Tentar de novo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey, version]);
  return { ...st, tentar: () => { setSt((s) => ({ ...s, loading: true })); setVersion((v) => v + 1); } };
}

export function ProductSetsTab({ ctx, isOwner: isOwner, reloadKey: reloadKey, onLoaded: onLoaded }: { ctx: Ctx; isOwner: boolean; reloadKey: number; onLoaded: (error?: string, n?: number) => void }) {
  const fallbackError = "Não deu para ler os conjuntos deste catálogo agora.";
  const l = useLoader(() => listProductSetsAction(ctx), reloadKey, onLoaded, fallbackError);
  const [q, setQ] = useState("");
  const [deleting, setDeleting] = useState<ProductSet | null>(null);
  const t = q.trim().toLowerCase();
  const all = l.items ?? [];
  const list = all.filter((c) => !t || c.name.toLowerCase().includes(t) || c.id.includes(t));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-auto sm:max-w-88 sm:flex-[1_1_14rem]">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input type="search" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} placeholder="Conjunto ou ID" aria-label="Buscar conjunto pelo nome ou ID" className={searchInputClass} />
        </label>
        {l.items && <span className="text-xs text-muted-foreground tabular-nums">{t ? `${list.length} de ${plural(all.length, "conjunto", "conjuntos")}` : plural(all.length, "conjunto", "conjuntos")}</span>}
        {isOwner && (
          <div className="sm:ml-auto">
            {/* disabled as in the reference itself: a product set is created from the checked products */}
            <Tip text="Marque os produtos na aba Produtos e use Criar conjunto.">
              <span tabIndex={0} className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border px-3 text-sm font-medium opacity-50" aria-disabled="true">
                <IconPlus className="size-4" />Novo conjunto<span className="sr-only">. Marque os produtos na aba Produtos e use Criar conjunto.</span>
              </span>
            </Tip>
          </div>
        )}
      </div>
      {l.loading && !l.items ? <ListSkeleton />
        : l.error ? <LoadError text={l.error} onRetry={l.tentar} retrying={l.loading} />
        : !all.length ? <div className={emptyBox}>{emptyCount(0, "conjunto", "conjuntos")}</div>
        : !list.length ? <div className={emptyBox}><span>Nenhum conjunto com esse nome ou ID.</span><Button variant="outline" className="h-8 px-3" onClick={() => setQ("")}>Limpar busca</Button></div>
        : (
          <ul aria-label="Conjuntos do catálogo" className="@container divide-y rounded-lg border">
            {list.map((c) => (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-3 @2xl:min-h-14 @2xl:grid-cols-[minmax(0,1fr)_9rem_auto]">
                <div className="flex min-w-0 flex-col items-start gap-1"><span className="text-sm font-medium break-words">{c.name}</span><CopyId id={c.id} /></div>
                <span className="col-start-1 text-sm text-muted-foreground tabular-nums @2xl:col-start-2 @2xl:row-start-1">{c.products === null ? "-" : plural(c.products, "produto", "produtos")}</span>
                {isOwner && <Button variant="outline" size="icon" className="col-start-2 row-start-1 size-8 @2xl:col-start-3" aria-label={`Excluir conjunto ${c.name}`} onClick={() => setDeleting(c)}><IconTrash /></Button>}
              </li>
            ))}
          </ul>
        )}
      {deleting && <DeleteProductSetDialog ctx={ctx} productSet={deleting} onClose={() => setDeleting(null)} onDone={l.tentar} />}
    </div>
  );
}
