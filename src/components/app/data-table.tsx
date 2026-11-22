"use client";
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, ChevronsUpDown, Columns3 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { rangeSelect } from "@/lib/selection";
import { loadVisible, PAGE_SIZES, paginate, saveVisible, sortRows, type SortDir } from "@/lib/table";
import { selectClass } from "./filter-bar";

export type Column<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  /** valor usado na ordenação; informe quando sortable */
  sortValue?: (row: T) => unknown;
  defaultVisible?: boolean; // padrão: true
};

export function DataTable<T>({
  id, columns, rows, rowKey, selectable, selected, onSelectedChange, empty, hidePager,
}: {
  id: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string;
  selectable?: boolean; selected?: string[]; onSelectedChange?: (keys: string[]) => void; empty?: ReactNode;
  /** linhas já paginadas por quem chama: esconde "por página" e o paginador */ hidePager?: boolean;
}) {
  const all = useMemo(() => columns.map((c) => c.id), [columns]);
  const defaults = useMemo(() => columns.filter((c) => c.defaultVisible !== false).map((c) => c.id), [columns]);
  const [visible, setVisible] = useState(defaults);
  const [perPage, setPerPage] = useState<number>(PAGE_SIZES[0]);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ col: string; dir: SortDir } | null>(null);
  const anchor = useRef<string | null>(null); // última linha clicada, base do Shift+clique
  const [inner, setInner] = useState<string[]>([]);
  const sel = selected ?? inner;
  const pick = (keys: string[]) => (onSelectedChange ? onSelectedChange(keys) : setInner(keys));

  // lê a escolha salva só depois de montar (evita diferença entre servidor e navegador)
  const allKey = all.join("|");
  const defKey = defaults.join("|");
  useEffect(() => {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* acesso bloqueado (modo privado/política) */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage só existe no navegador
    setVisible(loadVisible(store, id, allKey.split("|"), defKey.split("|")));
  }, [id, allKey, defKey]);
  const toggleCol = (col: string) => {
    const next = visible.includes(col) ? visible.filter((c) => c !== col) : all.filter((c) => c === col || visible.includes(c));
    if (!next.length) return;
    setVisible(next);
    try { saveVisible(window.localStorage, id, next); } catch { /* acesso bloqueado */ }
  };

  const sorted = useMemo(() => {
    const c = columns.find((x) => x.id === sort?.col);
    return c && sort ? sortRows(rows, c.sortValue ?? (() => null), sort.dir) : rows;
  }, [rows, columns, sort]);
  const pg = hidePager ? paginate(sorted.length, 1, Math.max(1, sorted.length)) : paginate(sorted.length, page, perPage);
  const pageRows = sorted.slice(pg.start, pg.end);
  const cols = columns.filter((c) => visible.includes(c.id));
  const pageKeys = pageRows.map(rowKey);
  const allOn = pageKeys.length > 0 && pageKeys.every((k) => sel.includes(k));
  const cycle = (col: string) => setSort(sort?.col !== col ? { col, dir: "asc" } : sort.dir === "asc" ? { col, dir: "desc" } : null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{pg.from} a {pg.to} de {sorted.length}</span>
        <div className="flex items-center gap-3">
          {!hidePager && <label className="flex items-center gap-2">
            Por página
            <select className={selectClass} value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}>
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>}
          <ColumnsMenu columns={columns} visible={visible} onToggle={toggleCol} />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/8">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/8 bg-muted/30 text-left">
              {selectable && (
                <th className="w-10 px-3 py-2.5">
                  <input type="checkbox" aria-label="Selecionar a página" checked={allOn} onChange={() => pick(allOn ? sel.filter((k) => !pageKeys.includes(k)) : [...new Set([...sel, ...pageKeys])])} />
                </th>
              )}
              {cols.map((c) => (
                <th key={c.id} aria-sort={sort?.col === c.id ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className="whitespace-nowrap px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {c.sortable ? (
                    <button type="button" onClick={() => cycle(c.id)} className="inline-flex items-center gap-1 uppercase transition-colors hover:text-foreground">
                      {c.header}
                      {sort?.col === c.id ? (sort.dir === "asc" ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-50" />}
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
                <tr key={k} className="border-b border-white/5 transition-colors last:border-0 hover:bg-muted/30">
                  {selectable && (
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox" aria-label="Selecionar linha" checked={sel.includes(k)} onChange={() => {}}
                        onClick={(e) => { pick(rangeSelect(pageKeys, sel, anchor.current, k, e.shiftKey)); anchor.current = k; }}
                      />
                    </td>
                  )}
                  {cols.map((c) => <td key={c.id} className="px-3 py-2.5 align-middle">{c.cell(r)}</td>)}
                </tr>
              );
            })}
            {!pageRows.length && <tr><td colSpan={cols.length + (selectable ? 1 : 0)} className="px-3 py-8 text-center text-muted-foreground">{empty ?? "Nada por aqui."}</td></tr>}
          </tbody>
        </table>
      </div>

      {!hidePager && <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
        <Button variant="outline" size="icon-sm" aria-label="Página anterior" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}><ChevronLeft /></Button>
        <span className="tabular-nums">{pg.page}/{pg.pages}</span>
        <Button variant="outline" size="icon-sm" aria-label="Próxima página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}><ChevronRight /></Button>
      </div>}
    </div>
  );
}

function ColumnsMenu<T>({ columns, visible, onToggle }: { columns: Column<T>[]; visible: string[]; onToggle: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panel = useId();
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <Button variant="outline" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        <Columns3 /> Colunas ({visible.length}/{columns.length})
      </Button>
      {open && (
        <div id={panel} className="animate-in fade-in-0 zoom-in-95 absolute right-0 z-20 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl border border-white/10 bg-popover p-2 text-popover-foreground shadow-lg duration-150">
          {columns.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted">
              <input type="checkbox" checked={visible.includes(c.id)} disabled={visible.length === 1 && visible.includes(c.id)} onChange={() => onToggle(c.id)} />
              {c.header}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
