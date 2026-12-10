"use client";
import { Popover } from "@base-ui/react/popover";
import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/app/empty-state";
import { Tip } from "@/components/tip";
import { IconCheck, IconChevronDown, IconChevronRight, IconCopy, IconInfoCircle, IconPlus, IconRefresh, IconSearch } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { filterCatalogs, type CatalogListItem } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { popoverBox, ColumnFilter } from "./column-filter";
import { applyColumns, visibleCount, isFilterActive, timeAgo, type CatalogColumn, type ColumnFilterValue, type SortOrder } from "./logic";
import { SharePixel } from "../pixels/share-pixel";
import type { PixelApp } from "./detail-view";
import { DeleteCatalogDialog, CatalogMenu, RenameCatalogDialog, type CatalogAction } from "./dialogs";
import { NewCatalogDialog } from "./new-catalog";

type Profile = { id: string; name: string };

// @container as in the reference: below @4xl the row becomes a column and the header disappears
const cols = "grid-cols-1 @4xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1.5fr)_7rem_minmax(0,1.6fr)_4.5rem]";
const triggerClass = "inline-flex min-h-9 cursor-pointer w-full items-center justify-between gap-2 rounded-[8px] border border-input bg-input/30 px-3 py-1.5 text-left text-sm shadow-xs outline-none transition-[color,box-shadow] hover:bg-input/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const toggleClass = "h-9 min-w-9 cursor-default gap-2 bg-transparent px-2 hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:bg-transparent dark:hover:bg-accent dark:aria-pressed:bg-accent";
// mt-2: in the reference the box sits in a flex-col gap-2 below the header (the list has no such gap)
const emptyClass = "mt-2 flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-muted-foreground";
const COLUMNS: [CatalogColumn, string][] = [["nome", "Catálogo"], ["bm", "BM"], ["produtos", "Produtos"], ["pixels", "Pixels"]];
const initials = (n: string) => n.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";

export function CopyId({ id }: { id: string }) {
  return (
    <button
      type="button" aria-label={`Copiar ${id}`}
      // sits above the row's click
      // local copy: copyText would already report the failure and two notices would show
      onClick={(e) => { e.stopPropagation(); void Promise.resolve().then(() => navigator.clipboard.writeText(id)).then(() => toast.success("Copiado para a área de transferência"), () => toast(`Não deu para copiar aqui. Selecione e copie: ${id}`)); }}
      className="inline-flex max-w-full min-w-0 items-start gap-1 rounded bg-muted px-1.5 py-0.5 text-left font-mono text-xs hover:bg-primary/15 hover:text-primary"
    >
      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{id}</span><IconCopy className="size-3 shrink-0 opacity-60" />
    </button>
  );
}

// "Atualizado há …" in the reference format based on the server read time; re-evaluated every 30 s
export function UpdatedAt({ iso }: { iso: string }) {
  const [now, setNow] = useState(() => Date.parse(iso));
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  return <span className="text-xs leading-4 text-muted-foreground">Atualizado {timeAgo(now - Date.parse(iso))}</span>;
}

// trigger + w-72 popover with search at the top (the reference's Perfil and BM pickers)
export function Picker({ aria, className, content, placeholder, searchAria, noResults, options, onPick }: {
  aria: string; className: string; content: ReactNode; placeholder: string; searchAria: string; noResults: string;
  options: { id: string; searchText: string; content: ReactNode }[]; onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  // keyboard highlight as in the reference's cmdk: starts at the 1st option, ↑/↓ move, Enter picks
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const t = q.trim().toLowerCase();
  const list = options.filter((o) => !t || o.searchText.toLowerCase().includes(t));
  const pick = (id: string) => { setOpen(false); setQ(""); onPick(id); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setHighlighted(0); if (!o) setQ(""); }}>
      <Popover.Trigger role="combobox" aria-label={aria} className={cn(triggerClass, className)}>
        {content}<IconChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={inputRef} className={cn(popoverBox, "w-72 rounded-[8px] p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <IconSearch className="size-4 shrink-0 opacity-50" />
              <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setHighlighted(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setHighlighted((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % Math.max(list.length, 1)); }
                  else if (e.key === "Enter" && list[highlighted]) { e.preventDefault(); pick(list[highlighted].id); }
                }}
                placeholder={placeholder} aria-label={searchAria} className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-[300px] overflow-y-auto p-1">
              {!list.length ? <p className="py-6 text-center text-sm">{noResults}</p> : list.map((o, i) => (
                <button key={o.id} type="button" data-selected={i === highlighted || undefined} onMouseEnter={() => setHighlighted(i)} onClick={() => pick(o.id)} className={cn("flex w-full cursor-default items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-sm outline-none focus-visible:bg-accent", i === highlighted && "bg-accent text-accent-foreground")}>
                  {o.content}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export const Avatar = ({ name: name }: { name: string }) => <span className="grid size-5 shrink-0 place-items-center rounded-full border border-primary/20 bg-muted text-[10px] font-medium">{initials(name)}</span>;

function CatalogRow({ c, isOwner, onOpen, onAction }: { c: CatalogListItem; isOwner: boolean; onOpen: () => void; onAction: (a: CatalogAction) => void }) {
  return (
    <li>
      <div className={cn("relative grid cursor-pointer items-start gap-x-4 gap-y-1 px-3 py-2 hover:bg-muted/30", cols)}>
        <div className="flex min-w-0 flex-col">
          <button type="button" onClick={onOpen} className="flex min-h-8 min-w-0 cursor-pointer items-center rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none">
            <span className="min-w-0 break-words">{c.name}</span>
          </button>
          <div className="relative z-10"><CopyId id={c.id} /></div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs @4xl:min-h-8"><span className="break-words">{c.bmName}</span></div>
        <div className="flex items-center text-xs tabular-nums @4xl:min-h-8">{c.products === null ? "—" : `${c.products.toLocaleString("pt-BR")} ${c.products === 1 ? "produto" : "produtos"}`}</div>
        <div className="relative z-10 flex min-w-0 flex-wrap items-center gap-1.5 @4xl:min-h-8">
          {!c.pixels ? <span className="text-xs text-muted-foreground">Pixels não lidos</span>
            : !c.pixels.length ? <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">Sem pixel</span>
            : (
              <ul className="flex min-w-0 flex-wrap gap-1">
                {c.pixels.map((p) => (
                  // the pixel status is not read: "Sem informação" is the reference's label for unknown
                  <li key={p.id}>
                    <Tip text={`ID ${p.id}, Sem informação`}>
                      <button type="button" aria-label={`${p.name}, ID ${p.id}, Sem informação`} className="inline-flex min-h-6 min-w-0 cursor-help items-center gap-1 rounded-full border px-2 py-0.5 text-left text-xs focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50" /><span className="break-words">{p.name}</span>
                      </button>
                    </Tip>
                  </li>
                ))}
              </ul>
            )}
        </div>
        <div className="relative z-10 flex items-center justify-end gap-1.5 @4xl:min-h-8">
          <CatalogMenu
            name={c.name} id={c.id} bmId={c.bmId} isOwner={isOwner} onOpen={onOpen} onAction={onAction}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md outline-none transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50"
          />
          <IconChevronRight className="hidden size-4 text-muted-foreground @4xl:block" />
        </div>
      </div>
    </li>
  );
}

export function CatalogView({ profiles, profileId, bms, rows, notices, updatedAt, canCreate, pixels = [] }: {
  profiles: Profile[]; profileId: string | null; bms: { id: string; name: string }[]; rows: CatalogListItem[]; notices: string[]; updatedAt: string; canCreate: boolean; pixels?: PixelApp[];
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);
  // filters in the URL as in the reference (?q=, ?bm=, ?semPixel=1, ?agrupar=bm&aberta=): replace, without adding to history, and without requesting the page from the server again
  const [q, setQ] = useState(sp.get("q") ?? "");
  const bm = sp.get("bm") ?? "";
  const noPixel = sp.get("semPixel") === "1";
  const groupByBm = sp.get("agrupar") === "bm";
  const openBmId = sp.get("aberta");
  const updateParams = (m: Record<string, string | null>) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v); else p.delete(k);
    window.history.replaceState(null, "", p.size ? `?${p}` : window.location.pathname);
  };
  const [columnFilters, setColumnFilters] = useState<Partial<Record<CatalogColumn, ColumnFilterValue>>>({});
  const [sortOrder, setSortOrder] = useState<SortOrder>(null);
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<{ a: CatalogAction; c: CatalogListItem } | null>(null);
  const hasPixelData = rows.some((r) => r.pixels);
  // "Sem pixel" only applies when Meta returned the pixels (empty pixels = none connected); without a read it hides nothing
  const list = useMemo(
    () => applyColumns(filterCatalogs(rows, q, bm).filter((c) => !noPixel || !hasPixelData || c.pixels?.length === 0), columnFilters, sortOrder),
    [rows, q, bm, noPixel, hasPixelData, columnFilters, sortOrder],
  );
  const groups = useMemo(() => {
    const m = new Map<string, [string, CatalogListItem[]]>();
    for (const c of list) m.set(c.bmId, [c.bmName, [...(m.get(c.bmId)?.[1] ?? []), c]]);
    return [...m].sort((x, y) => x[1][0].localeCompare(y[1][0], "pt-BR"));
  }, [list]);
  const columnFilterCount = Object.values(columnFilters).filter(isFilterActive).length;
  const activeCount = [q.trim(), bm, noPixel].filter(Boolean).length + columnFilterCount;
  const searchOnly = !!q.trim() && activeCount === 1;
  const profile = profiles.find((p) => p.id === profileId);
  const currentBm = bms.find((b) => b.id === bm);

  const clearFilters = () => {
    setQ(""); setColumnFilters({});
    updateParams({ q: null, bm: null, semPixel: null });
    searchRef.current?.focus();
  };
  const clearButton = <Button variant="outline" className="h-8 gap-1.5 px-3 text-muted-foreground" onClick={clearFilters}>Limpar filtros</Button>;

  if (!profile) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <h1 className="sr-only">Catálogo</h1>
        <EmptyState icon={ShoppingBag} title="Nenhum perfil conectado" text="Conecte um perfil do Facebook para listar e criar catálogos." action={<Link href="/conexoes" className={buttonVariants()}>Ir para Perfis</Link>} />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-3 pb-20 sm:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <Picker
          aria={`Perfil: ${profile.name}`} className="sm:w-auto sm:max-w-xs" placeholder="Nome do perfil" searchAria="Buscar perfil" noResults="Nenhum perfil"
          content={<span className="flex min-w-0 items-center gap-2"><Avatar name={profile.name} /><span className="min-w-0 font-medium break-words">Perfil: {profile.name}</span></span>}
          options={profiles.map((p) => ({ id: p.id, searchText: p.name, content: <><Avatar name={p.name} /><span className="min-w-0 flex-1 break-words">{p.name}</span>{p.id === profile.id && <IconCheck className="size-3.5 shrink-0 text-primary" />}</> }))}
          onPick={(id) => { if (id !== profile.id) start(() => router.push(`/catalogo?perfil=${id}`)); }}
        />
        <div className="flex items-center gap-2 sm:ml-auto">
          <UpdatedAt iso={updatedAt} />
          <Tip text="Atualizar catálogos">
            <Button variant="outline" size="icon" className="size-8" aria-label="Atualizar catálogos" disabled={pending} onClick={() => start(() => router.refresh())}>
              <IconRefresh className={cn(pending && "animate-spin")} />
            </Button>
          </Tip>
          {canCreate && <Button className="h-8 gap-1.5 border-0 px-2.5" onClick={() => setCreating(true)} disabled={!bms.length}><IconPlus /> Novo catálogo</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-64">
          <IconSearch className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchRef} type="search" value={q} maxLength={200} placeholder="Catálogo ou ID" aria-label="Buscar catálogo pelo nome ou ID"
            onChange={(e) => { setQ(e.target.value); updateParams({ q: e.target.value.trim() ? e.target.value : null }); }}
            className="h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
        {!groupByBm && (
          <Picker
            aria={`BM: ${currentBm?.name ?? "Todas as BMs"}`} className="sm:w-48" placeholder="Nome ou ID da BM" searchAria="Buscar BM pelo nome ou ID" noResults="Nenhuma BM"
            content={<span className="min-w-0 break-words">{currentBm?.name ?? "Todas as BMs"}</span>}
            options={[{ id: "", searchText: "Todas as BMs", content: "Todas as BMs" }, ...bms.map((b) => ({ id: b.id, searchText: `${b.name} ${b.id}`, content: <span className="min-w-0 break-words">{b.name}</span> }))]}
            onPick={(id) => updateParams({ bm: id || null })}
          />
        )}
        <Button variant="outline" className={toggleClass} aria-pressed={noPixel} disabled={!hasPixelData && !noPixel} onClick={() => updateParams({ semPixel: noPixel ? null : "1" })}>Sem pixel</Button>
        <Button variant="outline" className={toggleClass} aria-pressed={groupByBm} onClick={() => updateParams({ agrupar: groupByBm ? null : "bm", aberta: null })}>Agrupar por BM</Button>
        {activeCount > 0 && <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{activeCount} {activeCount === 1 ? "filtro ativo" : "filtros ativos"}{clearButton}</span>}
        <span className="ml-auto text-xs leading-4 text-muted-foreground tabular-nums">{visibleCount(list.length, rows.length)}</span>
      </div>

      {notices.length > 0 && (
        <div role="status" className="space-y-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-[13px] text-warning">
          {notices.map((a) => <p key={a}>{a}</p>)}
        </div>
      )}

      <section className="@container flex flex-col">
        <h1 className="sr-only">Catálogo</h1>
        {!groupByBm && (
          <div className={cn("hidden gap-x-4 border-b px-3 pb-1.5 @4xl:grid text-xs font-medium text-muted-foreground", cols)}>
            {COLUMNS.map(([col, h]) => (
              <span key={col}>
                <ColumnFilter
                  title={h} col={col} rows={rows} filter={columnFilters[col]}
                  onFilter={(f) => setColumnFilters((x) => ({ ...x, [col]: f }))} onSort={(dir) => setSortOrder({ col, dir })}
                />
              </span>
            ))}
            <span />
          </div>
        )}
        {!rows.length ? (
          <div className={emptyClass}>
            <span>Nenhum catálogo neste perfil</span>
            <Tip text="Criou pelo Facebook agora? Use Atualizar catálogos.">
              <button type="button" aria-label="Por que pode estar vazio" className="cursor-help rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"><IconInfoCircle className="size-4" /></button>
            </Tip>
          </div>
        ) : !list.length ? (
          <div className={emptyClass}><span>{searchOnly ? "Nenhum catálogo com esse nome ou ID." : "Nenhum catálogo com esses filtros."}</span>{clearButton}</div>
        ) : !groupByBm ? (
          <ul className="divide-y rounded-lg border">{list.map((c) => <CatalogRow key={c.id} c={c} isOwner={canCreate} onOpen={() => router.push(`/catalogo?perfil=${profile.id}&catalogo=${c.id}`)} onAction={(a) => setDialog({ a, c })} />)}</ul>
        ) : (
          <ul className="divide-y rounded-lg border">
            {groups.map(([bmId, [name, items]]) => {
              const on = openBmId === bmId;
              return (
                <li key={bmId} className={cn(on && "bg-muted/30")}>
                  <div className="relative grid items-start gap-x-4 gap-y-1 px-3 py-2 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1.6fr)]">
                    <div className="flex min-w-0 flex-col">
                      <button type="button" aria-expanded={on} onClick={() => updateParams({ aberta: on ? null : bmId })} className="flex min-h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-sm font-medium break-words after:absolute after:inset-0 hover:text-primary focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/50">
                        <IconChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", on && "rotate-90")} />
                        <span className="min-w-0 break-words">{name}</span>
                      </button>
                      <div className="relative z-10 pl-5.5"><span className="flex flex-wrap items-center gap-1.5"><CopyId id={bmId} /></span></div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs sm:min-h-8"><span className="tabular-nums">{items.length} {items.length === 1 ? "catálogo" : "catálogos"}</span></div>
                  </div>
                  {on && (
                    <div role="region" aria-label={name} className="border-t px-3 py-3 motion-safe:animate-in motion-safe:fade-in-0">
                      <ul className="divide-y rounded-lg border">{items.map((c) => <CatalogRow key={c.id} c={c} isOwner={canCreate} onOpen={() => router.push(`/catalogo?perfil=${profile.id}&catalogo=${c.id}`)} onAction={(a) => setDialog({ a, c })} />)}</ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {dialog?.a === "renomear" && <RenameCatalogDialog ctx={{ connectionId: profile.id, catalogId: dialog.c.id }} name={dialog.c.name} onClose={() => setDialog(null)} onDone={() => router.refresh()} />}
      {dialog?.a === "excluir" && <DeleteCatalogDialog ctx={{ connectionId: profile.id, catalogId: dialog.c.id }} name={dialog.c.name} products={dialog.c.products} onClose={() => setDialog(null)} onDone={() => router.refresh()} />}
      {dialog?.a === "compartilhar" && <SharePixel target={{ kind: "catalogos", pixelId: null, checked: [dialog.c.id] }} onClose={() => setDialog(null)} pixels={pixels} accounts={[]} bms={[]} />}
      {canCreate && <NewCatalogDialog open={creating} onClose={() => setCreating(false)} profile={profile} bms={bms} onCreated={() => router.refresh()} />}
    </div>
  );
}
