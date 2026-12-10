"use client";
import { Menu } from "@base-ui/react/menu";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Minus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { IconChevronLeft, IconChevronRight, IconChevronsLeft, IconChevronsRight, IconColumns3 } from "@/components/icons/tabler";
import { rangeSelect } from "@/lib/selection";
import { loadVisible, paginate, PER_PAGE_OPTIONS, saveVisible, sortRows, type SortDir } from "@/lib/table";
import { Select } from "@/components/app/select";

export type Column<T> = {
  id: string;
  header: ReactNode;
  /** name in the Columns menu when the header isn't text */
  label?: string;
  /** fixed column width in px, as in the reference (without it the width comes from the content) */
  width?: number;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  /** value used for sorting; provide it when sortable */
  sortValue?: (row: T) => unknown;
  defaultVisible?: boolean; // default: true
};

export function DataTable<T>({
  id, columns, rows, rowKey, selectable, selected, onSelectedChange, empty, hidePager, bare, toolbar, mobileCard,
}: {
  id: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string;
  selectable?: boolean; selected?: string[]; onSelectedChange?: (keys: string[]) => void; empty?: ReactNode;
  /** rows already paginated by the caller: hides "por página" and the pager */ hidePager?: boolean;
  /** no shell of its own (border, radius, background): the table fills the band of the surrounding card, like the reference Campaigns */ bare?: boolean;
  /** content to the left of the Columns bar (e.g. bulk actions) */ toolbar?: ReactNode;
  /** on mobile (<768px) each row becomes a card: `top` are the columns of the top line (e.g. key, name, actions; `primary`, default "nome", takes the space),
   *  `fields` are the ones shown below as label + value; same sorting, selection and pagination as the table */
  mobileCard?: { top: string[]; fields: string[]; primary?: string };
}) {
  const all = useMemo(() => columns.map((c) => c.id), [columns]);
  const defaults = useMemo(() => columns.filter((c) => c.defaultVisible !== false).map((c) => c.id), [columns]);
  const [visible, setVisible] = useState(defaults);
  const [perPage, setPerPage] = useState<number>(PER_PAGE_OPTIONS[0]);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ col: string; dir: SortDir } | null>(null);
  const anchor = useRef<string | null>(null); // last clicked row, anchor for Shift+click
  const [inner, setInner] = useState<string[]>([]);
  const sel = selected ?? inner;
  const pick = (keys: string[]) => (onSelectedChange ? onSelectedChange(keys) : setInner(keys));

  // reads the saved choice only after mounting (avoids a server/browser mismatch)
  const allKey = all.join("|");
  const defKey = defaults.join("|");
  useEffect(() => {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* access blocked (private mode/policy) */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser
    setVisible(loadVisible(store, id, allKey.split("|"), defKey.split("|")));
  }, [id, allKey, defKey]);
  const changeVisible = (next: string[]) => {
    if (!next.length) return;
    setVisible(next);
    try { saveVisible(window.localStorage, id, next, all); } catch { /* access blocked */ }
  };

  const sorted = useMemo(() => {
    const c = columns.find((x) => x.id === sort?.col);
    return c && sort ? sortRows(rows, c.sortValue ?? (() => null), sort.dir) : rows;
  }, [rows, columns, sort]);
  const pg = hidePager ? paginate(sorted.length, 1, Math.max(1, sorted.length)) : paginate(sorted.length, page, perPage || Math.max(1, sorted.length));
  const pageRows = sorted.slice(pg.start, pg.end);
  // a column with no title (key, actions) is always visible and outside the Columns menu, as in the reference
  const cols = columns.filter((c) => !c.header || visible.includes(c.id));
  const pageKeys = pageRows.map(rowKey);
  const allOn = pageKeys.length > 0 && pageKeys.every((k) => sel.includes(k));
  // "acoes" column pinned to the right: on 1366px screens the table scrolls sideways and the buttons stay visible (opaque background so the content passes underneath)
  const stickyClass = (c: Column<T>, th?: boolean) => (c.id === "acoes" ? `sticky right-0 z-[1] shadow-[-1px_0_0_var(--border)] ${th ? "bg-muted" : "bg-card group-hover/linha:bg-[color-mix(in_oklab,var(--accent)_60%,var(--card))]"}` : "");
  const cycle = (col: string) => setSort(sort?.col !== col ? { col, dir: "asc" } : sort.dir === "asc" ? { col, dir: "desc" } : null);

  // reference pager: top one py-2 on the card background, bottom one py-3 in muted/10 flush at the bottom (mt-auto)
  const pager = (top: boolean) => (
    <div className={`flex flex-wrap items-center justify-between gap-2 px-3 text-xs text-muted-foreground sm:px-4 ${top ? "border-b border-border bg-card py-2" : "mt-auto border-t border-border py-2.5"}`}>
      <div className="flex items-center gap-2 sm:gap-3">
        <span className="tabular-nums">{sorted.length ? `${pg.from}-${pg.to} de ${sorted.length}` : "0 registros"}</span>
        {!hidePager && <>
          <span className="hidden h-4 w-px bg-border sm:block" />
          <label className="flex items-center gap-1.5">
            <span className="hidden sm:inline">Por página:</span>
            <Select
              aria-label="Por página" value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}
              className="h-9 w-[65px] rounded-[8px] border border-input bg-input/30 px-3 text-xs leading-4 text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-[85px]"
            >
              {PER_PAGE_OPTIONS.map((n) => <option key={n} value={n} className="text-xs leading-4">{n || "Todas"}</option>)}
            </Select>
          </label>
        </>}
      </div>
      {!hidePager && (
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" className="hidden size-7 border-0 p-0 text-foreground sm:inline-flex" aria-label="Primeira página" disabled={pg.page <= 1} onClick={() => setPage(1)}><IconChevronsLeft className="size-3.5" /></Button>
          <Button variant="ghost" className="size-7 border-0 p-0 text-foreground" aria-label="Página anterior" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}><IconChevronLeft className="size-3.5" /></Button>
          <span className="px-1.5 whitespace-nowrap tabular-nums sm:px-2">{sorted.length ? `${pg.page} / ${pg.pages}` : "0 / 0"}</span>
          <Button variant="ghost" className="size-7 border-0 p-0 text-foreground" aria-label="Próxima página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}><IconChevronRight className="size-3.5" /></Button>
          <Button variant="ghost" className="hidden size-7 border-0 p-0 text-foreground sm:inline-flex" aria-label="Última página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.pages)}><IconChevronsRight className="size-3.5" /></Button>
        </div>
      )}
    </div>
  );

  return (
    // reference shell: radius 10 and border; `bare` sits flush with the card. The table scrolls inside when the height is limited
    <div className={bare ? "flex min-h-0 flex-1 flex-col" : "flex flex-col overflow-hidden rounded-xl border border-border bg-card"}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">{toolbar}</div>
        <ColumnsMenu columns={columns.filter((c) => c.header)} visible={visible} onToggle={changeVisible} />
      </div>
      {pager(true)}

      {mobileCard && (
        <ul className="flex flex-col gap-2 p-3 md:hidden">
          {pageRows.map((r) => {
            const k = rowKey(r);
            const pickColumns = (ids: string[]) => ids.map((i) => columns.find((c) => c.id === i)).filter((c): c is Column<T> => !!c);
            return (
              <li key={k} className={`rounded-xl border p-3 ${sel.includes(k) ? "border-primary/50 bg-primary-soft" : "border-border bg-card"}`}>
                <div className="flex items-start gap-2 [&_*]:min-w-0">
                  {selectable && <input type="checkbox" aria-label="Selecionar" className="mt-1.5" checked={sel.includes(k)} onChange={() => {}} onClick={() => pick(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])} />}
                  {pickColumns(mobileCard.top).map((c) => <div key={c.id} className={c.id === (mobileCard.primary ?? "nome") ? "min-w-0 flex-1 [&>div]:!w-auto" : "shrink-0"}>{c.cell(r)}</div>)}
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2 border-t border-border pt-2">
                  {pickColumns(mobileCard.fields).map((c) => (
                    <div key={c.id} className="min-w-0 [&>div]:!min-w-0">
                      <dt className="truncate text-[11px] text-subtle-foreground">{typeof c.header === "string" ? c.header : c.id}</dt>
                      <dd className="truncate text-sm text-foreground [&_*]:!text-left">{c.cell(r)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
          {!pageRows.length && <li className="py-10 text-center text-subtle-foreground">{empty ?? "Nada por aqui."}</li>}
        </ul>
      )}
      <div className={`min-h-0 flex-1 overflow-auto ${mobileCard ? "max-md:hidden" : ""}`}>
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-border bg-muted text-left">
              {selectable && (
                <th className="w-10 pr-0 pl-3">
                  <input type="checkbox" aria-label="Selecionar a página" checked={allOn} onChange={() => pick(allOn ? sel.filter((k) => !pageKeys.includes(k)) : [...new Set([...sel, ...pageKeys])])} />
                </th>
              )}
              {/* 5px divider between the headers, as in the reference */}
              {cols.map((c) => (
                <th key={c.id} style={c.width ? { width: c.width, minWidth: c.width } : undefined} aria-sort={sort?.col === c.id ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={`h-9 whitespace-nowrap px-3 text-xs font-medium text-muted-foreground ${stickyClass(c, true)}`}>
                  {c.sortable ? (
                    <button type="button" onClick={() => cycle(c.id)} className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
                      {c.header}
                      {sort?.col === c.id ? (sort.dir === "asc" ? <ArrowUp className="size-3.5 text-primary" /> : <ArrowDown className="size-3.5 text-primary" />) : <ArrowUpDown className="size-3.5 opacity-40" />}
                    </button>
                  ) : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => {
              const k = rowKey(r);
              return (
                <tr key={k} className="group/linha border-b border-border transition-colors last:border-0 hover:bg-accent/60">
                  {selectable && (
                    <td className="px-3 py-3">
                      <input
                        type="checkbox" aria-label="Selecionar linha" checked={sel.includes(k)} onChange={() => {}}
                        onClick={(e) => { pick(rangeSelect(pageKeys, sel, anchor.current, k, e.shiftKey)); anchor.current = k; }}
                      />
                    </td>
                  )}
                  {cols.map((c) => <td key={c.id} className={`whitespace-nowrap px-3 py-3 align-middle text-[14px] ${stickyClass(c)}`}>{c.cell(r)}</td>)}
                </tr>
              );
            })}
            {!pageRows.length && <tr><td colSpan={cols.length + (selectable ? 1 : 0)} className={`px-3 text-center text-subtle-foreground ${bare ? "" : "py-16"}`}>{empty ?? "Nada por aqui."}</td></tr>}
          </tbody>
        </table>
      </div>
      {pager(false)}
    </div>
  );
}

// reference Columns menu: 200px, "Marcar todas" + one row per column with ✓ on the left; unchecking all leaves only the first
function ColumnsMenu<T>({ columns, visible, onToggle }: { columns: Column<T>[]; visible: string[]; onToggle: (ids: string[]) => void }) {
  const allVisible = columns.every((c) => visible.includes(c.id));
  const n = columns.filter((c) => visible.includes(c.id)).length;
  const boxClass = "flex size-4 shrink-0 items-center justify-center rounded-[6px] border border-input bg-input/30 shadow-xs";
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="ghost" className="h-8 gap-1.5 border-0 px-2.5 text-xs" />}><IconColumns3 className="size-3.5" />Colunas</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className="w-[200px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:-translate-y-2 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Menu.CheckboxItem
              checked={allVisible} closeOnClick={false} onCheckedChange={(on) => onToggle(on ? columns.map((c) => c.id) : [columns[0].id])}
              className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-xs leading-4 font-medium outline-none select-none data-[highlighted]:bg-accent"
            >
              <span className={`${boxClass} ${allVisible ? "border-primary bg-primary text-primary-foreground" : ""}`}>{allVisible ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}</span>
              Marcar todas
            </Menu.CheckboxItem>
            <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
            <div className="max-h-[60vh] overflow-y-auto">
              {columns.map((c) => {
                const on = visible.includes(c.id);
                return (
                  <Menu.CheckboxItem
                    key={c.id} checked={on} closeOnClick={false} disabled={on && n === 1}
                    onCheckedChange={(v) => onToggle(v ? columns.filter((x) => x.id === c.id || visible.includes(x.id)).map((x) => x.id) : visible.filter((x) => x !== c.id))}
                    className="relative flex cursor-pointer items-center gap-2 rounded-[6px] py-1.5 pr-2 pl-8 text-xs leading-4 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent"
                  >
                    <Menu.CheckboxItemIndicator className="absolute left-2 flex size-4 items-center justify-center"><Check className="size-4" /></Menu.CheckboxItemIndicator>
                    {c.label ?? c.header}
                  </Menu.CheckboxItem>
                );
              })}
            </div>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
