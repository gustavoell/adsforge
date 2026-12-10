"use client";
import { Popover } from "@base-ui/react/popover";
import { useMemo, useState } from "react";
import { IconCheck, IconFilter } from "@/components/icons/tabler";
import { IconSortAscendingLetters, IconSortDescendingLetters } from "@/components/icons/tabler-catalog";
import type { CatalogListItem } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { NUM_OPS, TEXT_OPS, needsValue, columnValue, type CatalogColumn, type Condition, type ColumnFilterValue } from "./logic";

// the reference's popover surface: md shadow, enters and leaves with fade + zoom in 150 ms
export const popoverBox = "origin-[var(--transform-origin)] border border-border bg-popover text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0";
const NO_CONDITION: Condition = { op: "Nenhuma", v: "", v2: "" };
const fieldClass = "w-full rounded-lg border border-input bg-muted/40 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none";
const sortBtn = "flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
const clearBtn = "flex-1 cursor-pointer rounded-lg bg-muted px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent";
const applyBtn = "flex-1 cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs text-primary-foreground transition-colors hover:opacity-90";
const linkBtn = "cursor-pointer text-[10px] text-primary hover:opacity-80";

// column title that opens the sort and filter popover (by value or by condition), as in the reference
export function ColumnFilter({ title, col, rows, filter, onFilter, onSort }: {
  title: string; col: CatalogColumn; rows: CatalogListItem[]; filter?: ColumnFilterValue; onFilter: (f?: ColumnFilterValue) => void; onSort: (dir: "asc" | "desc") => void;
}) {
  const numeric = col === "produtos";
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"valor" | "cond">("valor");
  const [search, setSearch] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [cond, setCond] = useState<Condition>(NO_CONDITION);
  // distinct column values with how many rows have each one
  const values = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) { const v = columnValue(r, col); m.set(v, (m.get(v) ?? 0) + 1); }
    return [...m].sort((a, b) => (numeric ? Number(a[0]) - Number(b[0]) : a[0].localeCompare(b[0], "pt-BR")));
  }, [rows, col, numeric]);
  const t = search.trim().toLowerCase();
  const visible = values.filter(([v]) => !t || v.toLowerCase().includes(t));

  const handleOpenChange = (o: boolean) => {
    setOpen(o);
    if (!o) return;
    setSearch("");
    setChecked(filter?.values ?? values.map(([v]) => v));
    setCond(filter?.condition ?? NO_CONDITION);
    setTab(filter?.condition ? "cond" : "valor");
  };
  const close = (f?: ColumnFilterValue) => { onFilter(f); setOpen(false); };
  const apply = () => {
    if (tab === "cond") return close(cond.op === "Nenhuma" ? undefined : { condition: cond });
    close(values.every(([v]) => checked.includes(v)) ? undefined : { values: checked });
  };
  const sort = (dir: "asc" | "desc") => { onSort(dir); setOpen(false); };
  const toggle = (v: string) => setChecked((m) => (m.includes(v) ? m.filter((x) => x !== v) : [...m, v]));
  const footer = <><button type="button" onClick={() => close(undefined)} className={clearBtn}>Limpar filtro</button><button type="button" onClick={apply} className={applyBtn}>Aplicar</button></>;

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger className="relative inline-flex cursor-pointer items-center gap-1 font-semibold whitespace-nowrap text-foreground outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50">
        <span>{title}</span><IconFilter className="size-3 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} collisionPadding={8} className="z-50">
          <Popover.Popup aria-label={`Filtrar ${title}`} className={cn(popoverBox, "w-auto max-w-[min(92vw,640px)] min-w-[270px] overflow-hidden rounded-xl p-0")}>
            <div className="grid grid-cols-2 gap-1 border-b p-2">
              <button type="button" onClick={() => sort("asc")} className={sortBtn}><IconSortAscendingLetters className="size-3.5" />Ordenar A → Z</button>
              <button type="button" onClick={() => sort("desc")} className={sortBtn}><IconSortDescendingLetters className="size-3.5" />Ordenar Z → A</button>
            </div>
            <div className="flex border-b">
              {([["valor", "Filtrar por valor"], ["cond", "Filtrar por condição"]] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={cn("flex-1 cursor-pointer px-3 py-2 text-xs font-medium transition-colors", tab === k ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground")}>{l}</button>
              ))}
            </div>
            {tab === "valor" ? (
              <div>
                <div className="border-b p-2">
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar..." aria-label={`Pesquisar valores de ${title}`} className={cn(fieldClass, "py-1.5")} />
                </div>
                <div className="flex gap-2 border-b px-2 py-1.5">
                  <button type="button" className={linkBtn} onClick={() => setChecked(values.map(([v]) => v))}>Selecionar tudo</button>
                  <span className="text-muted-foreground opacity-40">|</span>
                  <button type="button" className={linkBtn} onClick={() => setChecked([])}>Limpar</button>
                </div>
                <div className="max-h-[200px] overflow-y-auto p-1">
                  {visible.map(([v, n]) => {
                    const on = checked.includes(v);
                    return (
                      <label key={v} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted">
                        <input type="checkbox" checked={on} onChange={() => toggle(v)} className="peer sr-only" />
                        <span className={cn("flex size-3.5 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring/50", on ? "border-primary bg-primary" : "border-input")}>{on && <IconCheck className="size-2.5 text-primary-foreground" />}</span>
                        <span className="flex-auto break-words pr-2">{v || "—"}</span>
                        <span className="shrink-0 opacity-60">( {n} )</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex gap-2 border-t p-2">{footer}</div>
              </div>
            ) : (
              <div className="space-y-3 p-3">
                <select aria-label="Condição" value={cond.op} onChange={(e) => setCond({ ...cond, op: e.target.value })} className={cn(fieldClass, "cursor-pointer appearance-none")}>
                  {(numeric ? NUM_OPS : TEXT_OPS).map((o) => <option key={o} value={o} className="bg-popover">{o}</option>)}
                </select>
                {needsValue(cond.op) && <input type={numeric ? "number" : "text"} value={cond.v} onChange={(e) => setCond({ ...cond, v: e.target.value })} placeholder="Valor..." aria-label="Valor" className={fieldClass} />}
                {cond.op === "Entre" && <input type="number" value={cond.v2} onChange={(e) => setCond({ ...cond, v2: e.target.value })} placeholder="Até..." aria-label="Até" className={fieldClass} />}
                <div className="flex gap-2">{footer}</div>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
