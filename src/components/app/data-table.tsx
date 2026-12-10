"use client";
import { Menu } from "@base-ui/react/menu";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Minus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { IconChevronLeft, IconChevronRight, IconChevronsLeft, IconChevronsRight, IconColumns3 } from "@/components/icons/tabler";
import { rangeSelect } from "@/lib/selection";
import { loadVisible, paginate, POR_PAGINA, saveVisible, sortRows, type SortDir } from "@/lib/table";
import { Select } from "@/components/app/select";

export type Column<T> = {
  id: string;
  header: ReactNode;
  /** nome no menu Colunas quando o header não é texto */
  label?: string;
  /** largura fixa da coluna em px, como na referência (sem ela a largura sai do conteúdo) */
  width?: number;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  /** valor usado na ordenação; informe quando sortable */
  sortValue?: (row: T) => unknown;
  defaultVisible?: boolean; // padrão: true
};

export function DataTable<T>({
  id, columns, rows, rowKey, selectable, selected, onSelectedChange, empty, hidePager, bare, toolbar, cartao,
}: {
  id: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string;
  selectable?: boolean; selected?: string[]; onSelectedChange?: (keys: string[]) => void; empty?: ReactNode;
  /** linhas já paginadas por quem chama: esconde "por página" e o paginador */ hidePager?: boolean;
  /** sem casca própria (borda, raio, fundo): a tabela ocupa a faixa do cartão em volta, como Campanhas da referência */ bare?: boolean;
  /** conteúdo à esquerda da barra do Colunas (ex.: ações em massa) */ toolbar?: ReactNode;
  /** no celular (<768px) cada linha vira um cartão: `topo` são as colunas da linha de cima (ex.: chave, nome, ações; `principal`, padrão "nome", ocupa o espaço),
   *  `campos` as que aparecem embaixo como rótulo + valor; mesma ordenação, seleção e paginação da tabela */
  cartao?: { topo: string[]; campos: string[]; principal?: string };
}) {
  const all = useMemo(() => columns.map((c) => c.id), [columns]);
  const defaults = useMemo(() => columns.filter((c) => c.defaultVisible !== false).map((c) => c.id), [columns]);
  const [visible, setVisible] = useState(defaults);
  const [perPage, setPerPage] = useState<number>(POR_PAGINA[0]);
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
  const mudarVisiveis = (next: string[]) => {
    if (!next.length) return;
    setVisible(next);
    try { saveVisible(window.localStorage, id, next, all); } catch { /* acesso bloqueado */ }
  };

  const sorted = useMemo(() => {
    const c = columns.find((x) => x.id === sort?.col);
    return c && sort ? sortRows(rows, c.sortValue ?? (() => null), sort.dir) : rows;
  }, [rows, columns, sort]);
  const pg = hidePager ? paginate(sorted.length, 1, Math.max(1, sorted.length)) : paginate(sorted.length, page, perPage || Math.max(1, sorted.length));
  const pageRows = sorted.slice(pg.start, pg.end);
  // coluna sem título (chave, ações) fica sempre à vista e fora do menu Colunas, como na referência
  const cols = columns.filter((c) => !c.header || visible.includes(c.id));
  const pageKeys = pageRows.map(rowKey);
  const allOn = pageKeys.length > 0 && pageKeys.every((k) => sel.includes(k));
  // coluna "acoes" presa à direita: em telas de 1366 a tabela rola para o lado e os botões continuam à vista (fundo opaco para o conteúdo passar por baixo)
  const fixa = (c: Column<T>, th?: boolean) => (c.id === "acoes" ? `sticky right-0 z-[1] shadow-[-1px_0_0_var(--border)] ${th ? "bg-muted" : "bg-card group-hover/linha:bg-[color-mix(in_oklab,var(--accent)_60%,var(--card))]"}` : "");
  const cycle = (col: string) => setSort(sort?.col !== col ? { col, dir: "asc" } : sort.dir === "asc" ? { col, dir: "desc" } : null);

  // paginador da referência: topo py-2 no fundo do cartão, rodapé py-3 em muted/10 encostado embaixo (mt-auto)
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
              {POR_PAGINA.map((n) => <option key={n} value={n} className="text-xs leading-4">{n || "Todas"}</option>)}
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
    // casca da referência: raio 10 e borda; `bare` encosta no cartão. A tabela rola por dentro quando a altura é limitada
    <div className={bare ? "flex min-h-0 flex-1 flex-col" : "flex flex-col overflow-hidden rounded-xl border border-border bg-card"}>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">{toolbar}</div>
        <ColumnsMenu columns={columns.filter((c) => c.header)} visible={visible} onToggle={mudarVisiveis} />
      </div>
      {pager(true)}

      {cartao && (
        <ul className="flex flex-col gap-2 p-3 md:hidden">
          {pageRows.map((r) => {
            const k = rowKey(r);
            const pega = (ids: string[]) => ids.map((i) => columns.find((c) => c.id === i)).filter((c): c is Column<T> => !!c);
            return (
              <li key={k} className={`rounded-xl border p-3 ${sel.includes(k) ? "border-primary/50 bg-primary-soft" : "border-border bg-card"}`}>
                <div className="flex items-start gap-2 [&_*]:min-w-0">
                  {selectable && <input type="checkbox" aria-label="Selecionar" className="mt-1.5" checked={sel.includes(k)} onChange={() => {}} onClick={() => pick(sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k])} />}
                  {pega(cartao.topo).map((c) => <div key={c.id} className={c.id === (cartao.principal ?? "nome") ? "min-w-0 flex-1 [&>div]:!w-auto" : "shrink-0"}>{c.cell(r)}</div>)}
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2 border-t border-border pt-2">
                  {pega(cartao.campos).map((c) => (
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
      <div className={`min-h-0 flex-1 overflow-auto ${cartao ? "max-md:hidden" : ""}`}>
        <table className="w-full text-[14px]">
          <thead>
            <tr className="border-b border-border bg-muted text-left">
              {selectable && (
                <th className="w-10 pr-0 pl-3">
                  <input type="checkbox" aria-label="Selecionar a página" checked={allOn} onChange={() => pick(allOn ? sel.filter((k) => !pageKeys.includes(k)) : [...new Set([...sel, ...pageKeys])])} />
                </th>
              )}
              {/* divisória de 5px entre os títulos, como na referência */}
              {cols.map((c) => (
                <th key={c.id} style={c.width ? { width: c.width, minWidth: c.width } : undefined} aria-sort={sort?.col === c.id ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={`h-9 whitespace-nowrap px-3 text-xs font-medium text-muted-foreground ${fixa(c, true)}`}>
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
                  {cols.map((c) => <td key={c.id} className={`whitespace-nowrap px-3 py-3 align-middle text-[14px] ${fixa(c)}`}>{c.cell(r)}</td>)}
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

// menu Colunas da referência: 200px, "Marcar todas" + uma linha por coluna com ✓ à esquerda; desmarcar todas deixa só a primeira
function ColumnsMenu<T>({ columns, visible, onToggle }: { columns: Column<T>[]; visible: string[]; onToggle: (ids: string[]) => void }) {
  const todas = columns.every((c) => visible.includes(c.id));
  const n = columns.filter((c) => visible.includes(c.id)).length;
  const caixa = "flex size-4 shrink-0 items-center justify-center rounded-[6px] border border-input bg-input/30 shadow-xs";
  return (
    <Menu.Root>
      <Menu.Trigger render={<Button variant="ghost" className="h-8 gap-1.5 border-0 px-2.5 text-xs" />}><IconColumns3 className="size-3.5" />Colunas</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className="w-[200px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:-translate-y-2 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Menu.CheckboxItem
              checked={todas} closeOnClick={false} onCheckedChange={(on) => onToggle(on ? columns.map((c) => c.id) : [columns[0].id])}
              className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-xs leading-4 font-medium outline-none select-none data-[highlighted]:bg-accent"
            >
              <span className={`${caixa} ${todas ? "border-primary bg-primary text-primary-foreground" : ""}`}>{todas ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}</span>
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
