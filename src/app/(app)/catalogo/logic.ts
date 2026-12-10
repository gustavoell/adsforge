// Pure rules of the Catalog screen (no network): counter, "Atualizado há", filters and sort by column.
import type { CatalogListItem } from "@/lib/meta/catalog-rules";

export type CatalogColumn = "nome" | "bm" | "produtos" | "pixels";
export type Condition = { op: string; v: string; v2: string };
export type ColumnFilterValue = { values?: string[]; condition?: Condition };
export type SortOrder = { col: CatalogColumn; dir: "asc" | "desc" } | null;

export const TEXT_OPS = ["Nenhuma", "Contém", "Não contém", "É igual a", "Não é igual a", "Começa com", "Termina com", "Está vazio", "Não está vazio"];
export const NUM_OPS = ["Nenhuma", "É igual a", "Não é igual a", "Maior que", "Maior ou igual a", "Menor que", "Menor ou igual a", "Entre"];
// conditions that take no value
const NO_VALUE_OPS = ["Nenhuma", "Está vazio", "Não está vazio"];
export const needsValue = (op: string) => !NO_VALUE_OPS.includes(op);

const plural = (n: number) => (n === 1 ? "catálogo" : "catálogos");
// "1 catálogo", "Nenhum catálogo", with a filter "Nenhum de 1 catálogo" / "2 de 5 catálogos" (reference texts)
export function visibleCount(visible: number, total: number): string {
  if (visible === total) return total ? `${total} ${plural(total)}` : "Nenhum catálogo";
  return `${visible || "Nenhum"} de ${total} ${plural(total)}`;
}

// distance in the date-fns pt-BR format the reference uses ("há menos de um minuto", "há cerca de 1 hora", "há 3 dias")
export function timeAgo(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "há menos de um minuto";
  if (m < 45) return m === 1 ? "há 1 minuto" : `há ${m} minutos`;
  if (m < 90) return "há cerca de 1 hora";
  const h = Math.round(m / 60);
  if (h < 24) return `há cerca de ${h} horas`;
  const d = Math.round(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

export function columnValue(c: CatalogListItem, col: CatalogColumn): string {
  if (col === "nome") return c.name;
  if (col === "bm") return c.bmName;
  if (col === "produtos") return c.products === null ? "" : String(c.products);
  return (c.pixels ?? []).map((p) => p.name).join(", ");
}

function matches(v: string, { op, v: a, v2: b }: Condition, numeric: boolean): boolean {
  if (op === "Nenhuma") return true;
  if (op === "Está vazio") return !v.trim();
  if (op === "Não está vazio") return !!v.trim();
  if (!a.trim()) return true; // a condition without a typed value does not filter
  if (numeric) {
    if (!v) return false;
    const n = Number(v), x = Number(a), y = Number(b);
    if (op === "É igual a") return n === x;
    if (op === "Não é igual a") return n !== x;
    if (op === "Maior que") return n > x;
    if (op === "Maior ou igual a") return n >= x;
    if (op === "Menor que") return n < x;
    if (op === "Menor ou igual a") return n <= x;
    const upper = b.trim() ? y : x; // "Entre" without the second value becomes "igual a"
    if (op === "Entre") return n >= Math.min(x, upper) && n <= Math.max(x, upper);
    return true;
  }
  const t = v.toLowerCase(), q = a.trim().toLowerCase();
  if (op === "Contém") return t.includes(q);
  if (op === "Não contém") return !t.includes(q);
  if (op === "É igual a") return t === q;
  if (op === "Não é igual a") return t !== q;
  if (op === "Começa com") return t.startsWith(q);
  if (op === "Termina com") return t.endsWith(q);
  return true;
}

export const isFilterActive = (f?: ColumnFilterValue) => !!(f?.values || (f?.condition && f.condition.op !== "Nenhuma"));

// column filters (checked values or condition) and then the order chosen in the popover
export function applyColumns(rows: CatalogListItem[], filters: Partial<Record<CatalogColumn, ColumnFilterValue>>, order: SortOrder): CatalogListItem[] {
  const active = (Object.entries(filters) as [CatalogColumn, ColumnFilterValue][]).filter(([, f]) => isFilterActive(f));
  const out = rows.filter((c) => active.every(([col, f]) => {
    const v = columnValue(c, col);
    return (!f.values || f.values.includes(v)) && (!f.condition || matches(v, f.condition, col === "produtos"));
  }));
  if (!order) return out;
  const s = order.dir === "asc" ? 1 : -1;
  return [...out].sort((x, y) => {
    if (order.col === "produtos") return s * ((x.products ?? -1) - (y.products ?? -1));
    return s * columnValue(x, order.col).localeCompare(columnValue(y, order.col), "pt-BR");
  });
}
