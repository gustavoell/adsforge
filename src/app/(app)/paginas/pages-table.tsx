"use client";
import { Menu } from "@base-ui/react/menu";
import { Check, Minus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Select } from "@/components/app/select";
import { IconChevronLeft, IconChevronRight } from "@/components/icons/tabler";
import { IconArrowDown, IconArrowUp, IconArrowsUpDown, IconChevronsLeft, IconChevronsRight, IconColumns3 } from "./icons";
import { Button } from "@/components/ui/button";
import { rangeSelect } from "@/lib/selection";
import { loadVisible, paginate, saveVisible, sortRows } from "@/lib/table";
import { readSort, PER_PAGE_OPTIONS, nextSort, saveSort, type SortState } from "./logic";

// Pages screen table in the reference design (flush with the card, sticky header, resizable columns).
// Kept local because the shared DataTable has a different design; once the frame matches DataTable, this one can go.
export type TableColumn<T> = {
  id: string;
  header: string;
  /** name in the Columns menu, when different from the header */ menu?: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => unknown;
  /** initial minimum width (px) and resize limits */ size?: number; min?: number; max?: number;
  defaultVisible?: boolean;
  /** outside the Columns menu and always visible (row actions) */ pinned?: boolean;
  /** after the title in the header (tip icon, badge) */ extra?: ReactNode;
};

const boxClass = "flex size-4 shrink-0 items-center justify-center rounded-[6px] border border-input bg-input/30 shadow-xs";

export function PagesTable<T>({ id, columns, rows, rowKey, selected, onSelectedChange, toolbar, empty }: {
  id: string; columns: TableColumn<T>[]; rows: T[]; rowKey: (r: T) => string;
  selected: string[]; onSelectedChange: (keys: string[]) => void; toolbar?: ReactNode; empty: ReactNode;
}) {
  const menuCols = useMemo(() => columns.filter((c) => !c.pinned), [columns]);
  const allKey = menuCols.map((c) => c.id).join("|");
  const defKey = menuCols.filter((c) => c.defaultVisible !== false).map((c) => c.id).join("|");
  const [visible, setVisible] = useState(() => defKey.split("|"));
  const [sort, setSort] = useState<SortState>(null);
  const [perPage, setPerPage] = useState<number>(PER_PAGE_OPTIONS[0]);
  const [page, setPage] = useState(1);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const anchor = useRef<string | null>(null); // last clicked row, anchor for Shift+click

  // saved choices only after mounting (avoids a server/browser mismatch)
  useEffect(() => {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* access blocked */ }
    /* eslint-disable react-hooks/set-state-in-effect -- localStorage only exists in the browser */
    setVisible(loadVisible(store, id, allKey.split("|"), defKey.split("|")));
    setSort(readSort(store, id, allKey.split("|")));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [id, allKey, defKey]);

  const changeVisible = (next: string[]) => {
    if (!next.length) return;
    setVisible(next);
    try { saveVisible(window.localStorage, id, next, allKey.split("|")); } catch { /* access blocked */ }
  };
  const toggleSort = (col: string) => {
    const o = nextSort(sort, col);
    setSort(o);
    try { saveSort(window.localStorage, id, o); } catch { /* access blocked */ }
  };

  const sorted = useMemo(() => {
    const c = columns.find((x) => x.id === sort?.col);
    return c?.sortValue && sort ? sortRows(rows, c.sortValue, sort.dir) : rows;
  }, [rows, columns, sort]);
  const pg = paginate(sorted.length, page, perPage || Math.max(1, sorted.length));
  const pageRows = sorted.slice(pg.start, pg.end);
  const cols = columns.filter((c) => c.pinned || visible.includes(c.id));
  const pageKeys = pageRows.map(rowKey);
  const allOn = pageKeys.length > 0 && pageKeys.every((k) => selected.includes(k));
  const someOn = pageKeys.some((k) => selected.includes(k));

  // 24px handle at the corner of the header: drags the column's minimum width within its limits
  const startResize = (c: TableColumn<T>, e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const w0 = e.currentTarget.parentElement!.getBoundingClientRect().width, x0 = e.clientX;
    const move = (ev: PointerEvent) => setWidths((l) => ({ ...l, [c.id]: Math.min(c.max ?? Infinity, Math.max(c.min ?? 0, w0 + ev.clientX - x0)) }));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const allVisible = menuCols.every((c) => visible.includes(c.id));
  const pager = (top: boolean) => (
    <div className={`flex items-center justify-between gap-2 px-4 text-xs text-muted-foreground ${top ? "border-b border-border bg-card py-2" : "border-t border-border bg-muted/10 py-3"}`}>
      <div className="flex items-center gap-3">
        <span className="tabular-nums">{sorted.length ? `${pg.from}-${pg.to} de ${sorted.length}` : "0 registros"}</span>
        <span className="h-4 w-px bg-border" />
        <label className="flex items-center gap-1.5">
          Por página:
          <Select
            aria-label="Por página" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}
            className="h-9 w-[85px] rounded-[8px] border border-input bg-input/30 px-3 text-xs leading-4 text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {PER_PAGE_OPTIONS.map((n) => <option key={n} value={n} className="text-xs leading-4">{n || "Todas"}</option>)}
          </Select>
        </label>
      </div>
      <div className="flex items-center gap-0.5">
        <Button variant="ghost" className="size-7 border-0 p-0 text-foreground" aria-label="Primeira página" disabled={pg.page <= 1} onClick={() => setPage(1)}><IconChevronsLeft className="size-3.5" /></Button>
        <Button variant="ghost" className="size-7 border-0 p-0 text-foreground" aria-label="Página anterior" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}><IconChevronLeft className="size-3.5" /></Button>
        <span className="px-2 tabular-nums">{sorted.length ? `${pg.page} / ${pg.pages}` : "0 / 0"}</span>
        <Button variant="ghost" className="size-7 border-0 p-0 text-foreground" aria-label="Próxima página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}><IconChevronRight className="size-3.5" /></Button>
        <Button variant="ghost" className="size-7 border-0 p-0 text-foreground" aria-label="Última página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.pages)}><IconChevronsRight className="size-3.5" /></Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-border bg-muted/10 px-4 py-2">
        <div className="min-w-0">{toolbar}</div>
        <Menu.Root>
          <Menu.Trigger render={<Button variant="ghost" className="h-8 gap-1.5 border-0 px-2.5 text-xs" />}><IconColumns3 className="size-3.5" />Colunas</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
              <Menu.Popup className="w-[200px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:-translate-y-2 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                {/* unchecking all leaves only the first column: the table never ends up with no columns */}
                <Menu.CheckboxItem
                  checked={allVisible} closeOnClick={false} onCheckedChange={(on) => changeVisible(on ? menuCols.map((c) => c.id) : [menuCols[0].id])}
                  className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-xs leading-4 font-medium outline-none select-none data-[highlighted]:bg-accent"
                >
                  <span className={`${boxClass} ${allVisible ? "border-primary bg-primary text-primary-foreground" : ""}`}>{allVisible ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}</span>
                  Marcar todas
                </Menu.CheckboxItem>
                <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                <div className="max-h-[60vh] overflow-y-auto">
                  {menuCols.map((c) => {
                    const on = visible.includes(c.id);
                    return (
                      <Menu.CheckboxItem
                        key={c.id} checked={on} closeOnClick={false} disabled={on && visible.length === 1}
                        onCheckedChange={(v) => changeVisible(v ? menuCols.filter((x) => x.id === c.id || visible.includes(x.id)).map((x) => x.id) : visible.filter((x) => x !== c.id))}
                        className="relative flex cursor-pointer items-center gap-2 rounded-[6px] py-1.5 pr-2 pl-8 text-xs leading-4 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
                      >
                        <Menu.CheckboxItemIndicator className="absolute left-2 flex size-4 items-center justify-center"><Check className="size-4" /></Menu.CheckboxItemIndicator>
                        {c.menu ?? c.header}
                      </Menu.CheckboxItem>
                    );
                  })}
                </div>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      {pager(true)}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-auto min-w-full table-auto text-sm">
          <thead className="sticky top-0 z-20 bg-muted">
            <tr className="group/cab border-b border-border bg-muted/50">
              <th className="h-10 w-10 border-r-[5px] border-border/50 pr-0 pl-2 text-left" style={{ minWidth: 40 }}>
                <input
                  type="checkbox" aria-label="Selecionar todas as linhas" checked={allOn}
                  ref={(el) => { if (el) el.indeterminate = someOn && !allOn; }}
                  onChange={() => onSelectedChange(allOn ? selected.filter((k) => !pageKeys.includes(k)) : [...new Set([...selected, ...pageKeys])])}
                />
              </th>
              {cols.map((c) => {
                const activeDir = sort?.col === c.id ? sort.dir : null;
                return (
                  <th
                    key={c.id} style={{ minWidth: widths[c.id] ?? c.size }}
                    aria-sort={activeDir ? (activeDir === "asc" ? "ascending" : "descending") : undefined}
                    className="relative h-10 border-r-[5px] border-border/50 px-2 text-left font-semibold whitespace-nowrap text-foreground"
                  >
                    {c.sortValue ? (
                      <div className="flex items-center gap-0.5">
                        <span>{c.header}</span>
                        <button type="button" aria-label={`Ordenar por ${c.header}`} onClick={() => toggleSort(c.id)} className="relative cursor-pointer rounded-[4px] p-0.5 transition-colors hover:bg-muted/80">
                          {activeDir === "asc" ? <IconArrowUp className="size-4" /> : activeDir === "desc" ? <IconArrowDown className="size-4" /> : <IconArrowsUpDown className="size-4 text-muted-foreground opacity-50" />}
                        </button>
                        {c.extra}
                      </div>
                    ) : c.extra ? <div className="flex items-center gap-1.5">{c.header}{c.extra}</div> : c.header}
                    {c.min !== undefined && (
                      <div aria-hidden onPointerDown={(e) => startResize(c, e)} className="absolute top-0 right-0 flex h-full w-6 cursor-col-resize touch-none justify-center opacity-0 transition-opacity group-hover/cab:opacity-100">
                        <div className="h-full w-1 bg-border" />
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => {
              const k = rowKey(r);
              const on = selected.includes(k);
              return (
                <tr key={k} data-state={on ? "selected" : undefined} className="group/linha border-b border-border transition-colors last:border-0 hover:bg-muted/50 data-[state=selected]:bg-muted">
                  <td className="pr-0 pl-2 align-middle">
                    <input
                      type="checkbox" aria-label="Selecionar linha" checked={on} onChange={() => {}}
                      onClick={(e) => { onSelectedChange(rangeSelect(pageKeys, selected, anchor.current, k, e.shiftKey)); anchor.current = k; }}
                    />
                  </td>
                  {cols.map((c) => <td key={c.id} className="p-2 align-middle whitespace-nowrap">{c.cell(r)}</td>)}
                </tr>
              );
            })}
            {!pageRows.length && <tr><td colSpan={cols.length + 1} className="p-2">{empty}</td></tr>}
          </tbody>
        </table>
      </div>
      {pager(false)}
    </div>
  );
}
