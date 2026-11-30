"use client";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { rangeSelect } from "@/lib/selection";
import { loadVisible, PAGE_SIZES, paginate, saveVisible, sortRows, type SortDir } from "@/lib/table";
import { selectClass } from "./filter-bar";
import { Select } from "@/components/app/select";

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
  // coluna "acoes" presa à direita: em telas de 1366 a tabela rola para o lado e os botões continuam à vista (fundo opaco para o conteúdo passar por baixo)
  const fixa = (c: Column<T>, th?: boolean) => (c.id === "acoes" ? `sticky right-0 z-[1] shadow-[-1px_0_0_var(--border)] ${th ? "bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))]" : "bg-background group-hover/linha:bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]"}` : "");
  const cycle = (col: string) => setSort(sort?.col !== col ? { col, dir: "asc" } : sort.dir === "asc" ? { col, dir: "desc" } : null);

  const pager = (top: boolean) => (
    <div className={`flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[13px] text-muted-foreground ${top ? "border-b" : "border-t"} border-border`}>
      <div className="flex items-center gap-4">
        <span className="tabular-nums">{sorted.length ? `${pg.from}-${pg.to} de ${sorted.length}` : "0 registros"}</span>
        {!hidePager && <label className="flex items-center gap-2">
          Por página:
          <Select className={`${selectClass} h-9 w-[85px] px-2 text-[12px]`} value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        </label>}
      </div>
      {!hidePager && (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="Primeira página" disabled={pg.page <= 1} onClick={() => setPage(1)}><ChevronsLeft /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Página anterior" disabled={pg.page <= 1} onClick={() => setPage(pg.page - 1)}><ChevronLeft /></Button>
          <span className="px-1 tabular-nums">{pg.page} / {pg.pages}</span>
          <Button variant="ghost" size="icon-sm" aria-label="Próxima página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.page + 1)}><ChevronRight /></Button>
          <Button variant="ghost" size="icon-sm" aria-label="Última página" disabled={pg.page >= pg.pages} onClick={() => setPage(pg.pages)}><ChevronsRight /></Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-background">
      <div className="flex justify-end border-b border-border px-4 py-2">
        <ColumnsMenu columns={columns} visible={visible} onToggle={toggleCol} />
      </div>
      {pager(true)}

      <div className="overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left">
              {selectable && (
                <th className="w-10 px-3">
                  <input type="checkbox" aria-label="Selecionar a página" checked={allOn} onChange={() => pick(allOn ? sel.filter((k) => !pageKeys.includes(k)) : [...new Set([...sel, ...pageKeys])])} />
                </th>
              )}
              {cols.map((c) => (
                <th key={c.id} aria-sort={sort?.col === c.id ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={`h-10 whitespace-nowrap px-3 text-[14px] font-semibold text-foreground ${fixa(c, true)}`}>
                  {c.sortable ? (
                    <button type="button" onClick={() => cycle(c.id)} className="inline-flex items-center gap-1.5 transition-colors hover:text-primary">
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
                <tr key={k} className="group/linha border-b border-border transition-colors last:border-0 hover:bg-muted/50">
                  {selectable && (
                    <td className="px-3 py-3">
                      <input
                        type="checkbox" aria-label="Selecionar linha" checked={sel.includes(k)} onChange={() => {}}
                        onClick={(e) => { pick(rangeSelect(pageKeys, sel, anchor.current, k, e.shiftKey)); anchor.current = k; }}
                      />
                    </td>
                  )}
                  {cols.map((c) => <td key={c.id} className={`whitespace-nowrap px-3 py-3 align-middle text-[14px] ${fixa(c)}`}>{c.cell(r)}</td>)}
                </tr>
              );
            })}
            {!pageRows.length && <tr><td colSpan={cols.length + (selectable ? 1 : 0)} className="px-3 py-16 text-center text-subtle-foreground">{empty ?? "Nada por aqui."}</td></tr>}
          </tbody>
        </table>
      </div>
      {pager(false)}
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
      <Button variant="ghost" className="h-8 px-2.5 text-[12px]" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        <Columns3 /> Colunas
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
