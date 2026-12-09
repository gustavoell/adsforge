"use client";
import { Menu } from "@base-ui/react/menu";
import { Check, Minus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Select } from "@/components/app/select";
import { IconChevronLeft, IconChevronRight } from "@/components/icons/tabler";
import { IconArrowDown, IconArrowUp, IconArrowsUpDown, IconChevronsLeft, IconChevronsRight, IconColumns3 } from "./icones";
import { Button } from "@/components/ui/button";
import { rangeSelect } from "@/lib/selection";
import { loadVisible, paginate, saveVisible, sortRows } from "@/lib/table";
import { lerOrdem, POR_PAGINA, proximaOrdem, salvarOrdem, type Ordem } from "./logica";

// tabela da tela Páginas no desenho da referência (encostada no cartão, cabeçalho preso, colunas redimensionáveis).
// Local ao par porque a DataTable compartilhada tem outro desenho; quando a moldura igualar a DataTable, esta pode sair.
export type Coluna<T> = {
  id: string;
  header: string;
  /** nome no menu Colunas, quando diferente do cabeçalho */ menu?: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => unknown;
  /** largura mínima inicial (px) e limites do redimensionamento */ size?: number; min?: number; max?: number;
  defaultVisible?: boolean;
  /** fora do menu Colunas e sempre visível (ações da linha) */ fixa?: boolean;
  /** depois do título no cabeçalho (ícone de dica, selo) */ extra?: ReactNode;
};

const caixa = "flex size-4 shrink-0 items-center justify-center rounded-[6px] border border-input bg-input/30 shadow-xs";

export function Tabela<T>({ id, columns, rows, rowKey, selected, onSelectedChange, barra, empty }: {
  id: string; columns: Coluna<T>[]; rows: T[]; rowKey: (r: T) => string;
  selected: string[]; onSelectedChange: (keys: string[]) => void; barra?: ReactNode; empty: ReactNode;
}) {
  const menuCols = useMemo(() => columns.filter((c) => !c.fixa), [columns]);
  const allKey = menuCols.map((c) => c.id).join("|");
  const defKey = menuCols.filter((c) => c.defaultVisible !== false).map((c) => c.id).join("|");
  const [visible, setVisible] = useState(() => defKey.split("|"));
  const [ordem, setOrdem] = useState<Ordem>(null);
  const [porPagina, setPorPagina] = useState<number>(POR_PAGINA[0]);
  const [page, setPage] = useState(1);
  const [larg, setLarg] = useState<Record<string, number>>({});
  const anchor = useRef<string | null>(null); // última linha clicada, base do Shift+clique

  // escolhas salvas só depois de montar (evita diferença entre servidor e navegador)
  useEffect(() => {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* acesso bloqueado */ }
    /* eslint-disable react-hooks/set-state-in-effect -- localStorage só existe no navegador */
    setVisible(loadVisible(store, id, allKey.split("|"), defKey.split("|")));
    setOrdem(lerOrdem(store, id, allKey.split("|")));
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [id, allKey, defKey]);

  const mudarVisiveis = (next: string[]) => {
    if (!next.length) return;
    setVisible(next);
    try { saveVisible(window.localStorage, id, next, allKey.split("|")); } catch { /* acesso bloqueado */ }
  };
  const ordenar = (col: string) => {
    const o = proximaOrdem(ordem, col);
    setOrdem(o);
    try { salvarOrdem(window.localStorage, id, o); } catch { /* acesso bloqueado */ }
  };

  const sorted = useMemo(() => {
    const c = columns.find((x) => x.id === ordem?.col);
    return c?.sortValue && ordem ? sortRows(rows, c.sortValue, ordem.dir) : rows;
  }, [rows, columns, ordem]);
  const pg = paginate(sorted.length, page, porPagina || Math.max(1, sorted.length));
  const pageRows = sorted.slice(pg.start, pg.end);
  const cols = columns.filter((c) => c.fixa || visible.includes(c.id));
  const pageKeys = pageRows.map(rowKey);
  const allOn = pageKeys.length > 0 && pageKeys.every((k) => selected.includes(k));
  const someOn = pageKeys.some((k) => selected.includes(k));

  // alça de 24px no canto do cabeçalho: arrasta a largura mínima da coluna dentro dos limites dela
  const arrastar = (c: Coluna<T>, e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const w0 = e.currentTarget.parentElement!.getBoundingClientRect().width, x0 = e.clientX;
    const move = (ev: PointerEvent) => setLarg((l) => ({ ...l, [c.id]: Math.min(c.max ?? Infinity, Math.max(c.min ?? 0, w0 + ev.clientX - x0)) }));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const todas = menuCols.every((c) => visible.includes(c.id));
  const pager = (top: boolean) => (
    <div className={`flex items-center justify-between gap-2 px-4 text-xs text-muted-foreground ${top ? "border-b border-border bg-card py-2" : "border-t border-border bg-muted/10 py-3"}`}>
      <div className="flex items-center gap-3">
        <span className="tabular-nums">{sorted.length ? `${pg.from}-${pg.to} de ${sorted.length}` : "0 registros"}</span>
        <span className="h-4 w-px bg-border" />
        <label className="flex items-center gap-1.5">
          Por página:
          <Select
            aria-label="Por página" value={porPagina} onChange={(e) => { setPorPagina(Number(e.target.value)); setPage(1); }}
            className="h-9 w-[85px] rounded-[8px] border border-input bg-input/30 px-3 text-xs leading-4 text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {POR_PAGINA.map((n) => <option key={n} value={n} className="text-xs leading-4">{n || "Todas"}</option>)}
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
        <div className="min-w-0">{barra}</div>
        <Menu.Root>
          <Menu.Trigger render={<Button variant="ghost" className="h-8 gap-1.5 border-0 px-2.5 text-xs" />}><IconColumns3 className="size-3.5" />Colunas</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
              <Menu.Popup className="w-[200px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:-translate-y-2 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
                {/* desmarcar todas deixa só a primeira coluna: a tabela nunca fica sem coluna */}
                <Menu.CheckboxItem
                  checked={todas} closeOnClick={false} onCheckedChange={(on) => mudarVisiveis(on ? menuCols.map((c) => c.id) : [menuCols[0].id])}
                  className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-xs leading-4 font-medium outline-none select-none data-[highlighted]:bg-accent"
                >
                  <span className={`${caixa} ${todas ? "border-primary bg-primary text-primary-foreground" : ""}`}>{todas ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}</span>
                  Marcar todas
                </Menu.CheckboxItem>
                <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
                <div className="max-h-[60vh] overflow-y-auto">
                  {menuCols.map((c) => {
                    const on = visible.includes(c.id);
                    return (
                      <Menu.CheckboxItem
                        key={c.id} checked={on} closeOnClick={false} disabled={on && visible.length === 1}
                        onCheckedChange={(v) => mudarVisiveis(v ? menuCols.filter((x) => x.id === c.id || visible.includes(x.id)).map((x) => x.id) : visible.filter((x) => x !== c.id))}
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
                const ativo = ordem?.col === c.id ? ordem.dir : null;
                return (
                  <th
                    key={c.id} style={{ minWidth: larg[c.id] ?? c.size }}
                    aria-sort={ativo ? (ativo === "asc" ? "ascending" : "descending") : undefined}
                    className="relative h-10 border-r-[5px] border-border/50 px-2 text-left font-semibold whitespace-nowrap text-foreground"
                  >
                    {c.sortValue ? (
                      <div className="flex items-center gap-0.5">
                        <span>{c.header}</span>
                        <button type="button" aria-label={`Ordenar por ${c.header}`} onClick={() => ordenar(c.id)} className="relative cursor-pointer rounded-[4px] p-0.5 transition-colors hover:bg-muted/80">
                          {ativo === "asc" ? <IconArrowUp className="size-4" /> : ativo === "desc" ? <IconArrowDown className="size-4" /> : <IconArrowsUpDown className="size-4 text-muted-foreground opacity-50" />}
                        </button>
                        {c.extra}
                      </div>
                    ) : c.extra ? <div className="flex items-center gap-1.5">{c.header}{c.extra}</div> : c.header}
                    {c.min !== undefined && (
                      <div aria-hidden onPointerDown={(e) => arrastar(c, e)} className="absolute top-0 right-0 flex h-full w-6 cursor-col-resize touch-none justify-center opacity-0 transition-opacity group-hover/cab:opacity-100">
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
