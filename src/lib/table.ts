// pure DataTable logic (tested in tests/table.test.ts)
export const PAGE_SIZES = [25, 50, 100] as const;
// the reference tables' "Por página"; 0 = All
export const PER_PAGE_OPTIONS = [50, 250, 1000, 0] as const;

export function paginate(total: number, page: number, perPage: number) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const p = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  const start = (p - 1) * perPage;
  const end = Math.min(total, start + perPage);
  return { page: p, pages, start, end, from: total === 0 ? 0 : start + 1, to: end };
}

export type SortDir = "asc" | "desc";

// empty always goes last; numbers compare as numbers, the rest as pt-BR text
export function sortRows<T>(rows: readonly T[], get: (r: T) => unknown, dir: SortDir | null): T[] {
  if (!dir) return [...rows];
  const sign = dir === "asc" ? 1 : -1;
  const empty = (v: unknown) => v === null || v === undefined || v === "";
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (empty(x) || empty(y)) return empty(x) && empty(y) ? 0 : empty(x) ? 1 : -1;
    if (typeof x === "number" && typeof y === "number") return (x - y) * sign;
    return String(x).localeCompare(String(y), "pt-BR", { numeric: true, sensitivity: "base" }) * sign;
  });
}

type Store = Pick<Storage, "getItem" | "setItem">;
const key = (tableId: string) => `adsforge:colunas:${tableId}`;

// saved visible columns; ids that no longer exist are dropped; nothing valid = defaults.
// Saved as { v: visible, all: columns that existed }: a default column added after the choice shows up on its own (the old format, just the list, can't tell which are new)
export function loadVisible(store: Store | null, tableId: string, all: string[], defaults: string[]): string[] {
  try {
    const raw = JSON.parse(store?.getItem(key(tableId)) ?? "null") as unknown;
    const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as { v?: unknown; all?: unknown }) : null;
    const saved = Array.isArray(raw) ? raw : Array.isArray(obj?.v) ? obj.v : null;
    const seen = Array.isArray(obj?.all) ? obj.all : null;
    if (saved) {
      const ok = all.filter((id) => saved.includes(id) || (seen && !seen.includes(id) && defaults.includes(id)));
      if (ok.length) return ok;
    }
  } catch { /* bad JSON: use the defaults */ }
  return defaults;
}

export function saveVisible(store: Store | null, tableId: string, visible: string[], all?: string[]) {
  try { store?.setItem(key(tableId), JSON.stringify(all ? { v: visible, all } : visible)); } catch { /* quota/private mode: ignore */ }
}
