"use client";
import { useEffect, useEffectEvent, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Tip } from "@/components/tip";
import { IconChevronRight, IconRefresh, IconSearch } from "@/components/icons/tabler";
import { IconShare } from "@/components/icons/tabler-pixels";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { profileCatalogs } from "./actions";
import { CopyIdChip, SearchPicker } from "./search-picker";
import { groupByBm, filterPixelCatalogs, type PixelCatalog } from "./pixel-rules";
import { STATE_BADGE, BADGE_BASE, StateBadge, NoPixelBadge } from "./pixels-view";

const COLS = "grid-cols-1 @xl:grid-cols-[auto_auto_auto_minmax(0,1fr)_9rem] @4xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.5fr)_7rem_minmax(0,1fr)_9rem]";
const rowClass = "relative grid items-start gap-x-4 gap-y-1 px-3 py-2";
const cellClass = "relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 @4xl:min-h-8";
const nameButton = "flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/50";
const searchInput = "h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const toggleButton = "h-9 min-w-9 cursor-default gap-2 bg-transparent px-2 hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:bg-transparent dark:hover:bg-accent";
const emptyClass = "flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const NOT_READ = "Não deu para ler os pixels deste catálogo.";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const Chevron = ({ on }: { on: boolean }) => <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />;

export type ReadState = { loading: boolean; at: string | null };
type CatalogData = { catalogs: PixelCatalog[]; bms: Set<string>; failures: string[] };

// Pixels Catalogs tab: read only when the tab opens and on each Refresh (reloadKey)
export function CatalogsTab({ q, setSearch, openId, toggle, withoutPixel, grouped, updateParams, reloadKey, isOwner, onShare, loading, setReadState }: {
  q: string; setSearch: (v: string) => void; openId: string | null; toggle: (id: string) => void; withoutPixel: boolean; grouped: boolean;
  updateParams: (m: Record<string, string | null>) => void; reloadKey: number; isOwner: boolean; onShare: (catalogId: string) => void;
  // the read lives in the parent: it spins the Refresh button and shows the time of this read, separate from the pixels'
  loading: boolean; setReadState: Dispatch<SetStateAction<ReadState>>;
}) {
  const [data, setData] = useState<CatalogData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [bm, setBm] = useState("");
  const requestSeq = useRef(0);
  const markRead = useEffectEvent(() => setReadState({ loading: false, at: new Date().toISOString() }));
  useEffect(() => {
    const seq = ++requestSeq.current;
    void profileCatalogs().then(
      (r) => {
        if (seq !== requestSeq.current) return;
        markRead();
        if (r.ok) { setData({ catalogs: r.catalogs, bms: new Set(r.bms), failures: r.failures }); setError(null); } else setError(r.error);
      },
      () => { if (seq === requestSeq.current) { markRead(); setError("Não deu para ler agora"); } },
    );
  }, [reloadKey, retryKey]);

  const allCatalogs = data?.catalogs ?? [];
  const bmList = [...new Map(allCatalogs.map((c) => [c.bmId, c.bmName])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  const filtered = filterPixelCatalogs(allCatalogs, { q, bm: grouped ? "" : bm, withoutPixel });
  const groups = groupByBm(filtered);
  const bmLabel = bmList.find(([id]) => id === bm)?.[1] ?? "Todas as BMs";

  const catalogRow = (c: PixelCatalog) => {
    const on = openId === c.id;
    const shareButton = isOwner && (
      <Button variant="outline" className="h-8 w-full gap-1.5 px-3 has-[>svg]:px-2.5" aria-label={`Compartilhar um pixel com o catálogo ${c.name}`} onClick={() => onShare(c.id)}><IconShare />Compartilhar</Button>
    );
    return (
      <li key={c.id} className={cn(on && "bg-muted/30")}>
        <div className={cn(rowClass, COLS)}>
          <div className="flex min-w-0 flex-col @xl:col-span-4 @4xl:col-span-1">
            <button type="button" aria-expanded={on} onClick={() => toggle(c.id)} className={nameButton}><Chevron on={on} /><span className="min-w-0 break-words">{c.name}</span></button>
            <div className="relative z-10 pl-5.5"><CopyIdChip id={c.id} /></div>
          </div>
          <div className={cn(cellClass, "text-xs")}><span className="break-words">{c.bmName}</span></div>
          <div className="flex items-center text-xs tabular-nums @4xl:min-h-8">{c.products === null ? "-" : plural(c.products, "produto", "produtos")}</div>
          <div className={cellClass}>
            {!c.pixels ? <Tip text={NOT_READ}><span className="cursor-help text-xs text-muted-foreground">—</span></Tip>
              : !c.pixels.length ? <Tip text="Sem pixel, o anúncio de catálogo não mede vendas."><span className="cursor-help"><NoPixelBadge /></span></Tip>
              : <span className="min-w-0 text-xs break-words" title={c.pixels.map((p) => p.name).join(", ")}>{c.pixels[0].name}{c.pixels.length > 1 && <span className="text-muted-foreground tabular-nums"> +{c.pixels.length - 1}</span>}</span>}
          </div>
          <div className={cn(cellClass, "w-full")}>{shareButton}</div>
        </div>
        {on && (
          <div role="region" aria-label={c.name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
            {!c.pixels?.length ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{c.pixels ? "Sem pixel" : NOT_READ}{c.pixels && isOwner && <span className="w-36">{shareButton}</span>}</div>
            ) : (
              <ul className="flex flex-col divide-y text-sm">
                {c.pixels.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                    <span className="flex min-w-0 flex-col gap-0.5"><span className="font-medium break-words">{p.name}</span><CopyIdChip id={p.id} /></span>
                    <StateBadge s={p.state} />
                    {p.owner && <span className="text-xs text-muted-foreground break-words">BM do pixel: {p.owner.name}</span>}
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
          <input type="search" value={q} maxLength={200} onChange={(e) => setSearch(e.target.value)} className={searchInput} placeholder="Catálogo, BM ou pixel" aria-label="Buscar catálogo, BM ou pixel pelo nome ou ID" />
        </label>
        {!grouped && (
          <SearchPicker
            aria={`BM: ${bmLabel}`} className="sm:w-48" placeholder="Nome ou ID da BM" searchAriaLabel="Buscar BM pelo nome ou ID" noResultsText="Nenhuma BM"
            content={<span className="min-w-0 truncate">{bmLabel}</span>}
            options={[{ id: "", searchText: "Todas as BMs", content: "Todas as BMs" }, ...bmList.map(([id, name]) => ({ id, searchText: `${name} ${id}`, content: <span className="min-w-0 break-words">{name}</span> }))]}
            onSelect={setBm}
          />
        )}
        <Button variant="outline" className={toggleButton} aria-pressed={withoutPixel} onClick={() => updateParams({ withoutPixel: withoutPixel ? null : "1" })}>Sem pixel</Button>
        <Button variant="outline" className={toggleButton} aria-pressed={grouped} onClick={() => { if (!grouped) setBm(""); updateParams({ group: grouped ? null : "bm", open: null }); }}>Agrupar por BM</Button>
        {data && <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">{grouped ? plural(groups.length, "BM", "BMs") : plural(filtered.length, "catálogo", "catálogos")}</span>}
      </div>

      {data && data.failures.length > 0 && (
        <div role="status" className="space-y-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-[13px] text-warning">{data.failures.map((f) => <p key={f}>{f}</p>)}</div>
      )}

      <section className="@container flex flex-col">
        <h1 className="sr-only">Pixels</h1>
        {loading || (!data && !error) ? <div aria-hidden className="h-64 animate-pulse rounded-lg bg-muted/50" />
          : error && !data ? (
            <div className={emptyClass}><span>{error}</span><Button variant="outline" className="h-8 gap-1.5 px-3" onClick={() => { setReadState((l) => ({ ...l, loading: true })); setRetryKey((v) => v + 1); }}><IconRefresh />Tentar de novo</Button></div>
          ) : !filtered.length ? <div className={emptyClass}>Nenhum catálogo</div>
          : !grouped ? (
            <>
              <div className={cn("hidden gap-x-4 border-b px-3 pb-1.5 text-xs font-medium text-muted-foreground @4xl:grid", COLS)}><span className="pl-5.5">Catálogo</span><span>BM</span><span>Produtos</span><span>Pixels</span><span className="sr-only">Compartilhar</span></div>
              <ul className="divide-y rounded-lg border">{filtered.map(catalogRow)}</ul>
            </>
          ) : (
            <ul className="divide-y rounded-lg border">
              {groups.map((g) => {
                const on = openId === g.id;
                const canShare = data!.bms.has(g.id);
                return (
                  <li key={g.id} className={cn(on && "bg-muted/30")}>
                    <div className={cn(rowClass, "grid-cols-1 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.4fr)_minmax(0,1.2fr)]")}>
                      <div className="flex min-w-0 flex-col">
                        <button type="button" aria-expanded={on} onClick={() => toggle(g.id)} className={nameButton}><Chevron on={on} /><span className="min-w-0 break-words">{g.name}</span></button>
                        <div className="relative z-10 pl-5.5"><CopyIdChip id={g.id} /></div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs sm:min-h-8"><span className="tabular-nums">{plural(g.catalogs.length, "catálogo", "catálogos")}</span></div>
                      <div className="relative z-10 flex flex-wrap items-center gap-1.5 sm:min-h-8">
                        {canShare ? (
                          <Tip text="Um perfil seu manda nesta BM."><span className={cn(BADGE_BASE, STATE_BADGE.recebendo, "cursor-help")}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />Você pode compartilhar por ela</span></Tip>
                        ) : (
                          <Tip text="Conecte um perfil que mande nesta BM."><span className="cursor-help text-xs text-muted-foreground">Nenhum perfil seu manda nela</span></Tip>
                        )}
                      </div>
                    </div>
                    {on && (
                      <div role="region" aria-label={g.name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
                        <ul className="divide-y rounded-lg border">{g.catalogs.map(catalogRow)}</ul>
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
