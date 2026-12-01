// lógica pura da DataTable (testada em tests/table.test.ts)
export const PAGE_SIZES = [25, 50, 100] as const;
// "Por página" das tabelas da referência; 0 = Todas
export const POR_PAGINA = [50, 250, 1000, 0] as const;

export function paginate(total: number, page: number, perPage: number) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const p = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  const start = (p - 1) * perPage;
  const end = Math.min(total, start + perPage);
  return { page: p, pages, start, end, from: total === 0 ? 0 : start + 1, to: end };
}

export type SortDir = "asc" | "desc";

// vazio vai sempre para o fim; número compara como número, o resto como texto pt-BR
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

// colunas visíveis salvas; ids que não existem mais são descartados; sem nada válido = padrão.
// Salvo como { v: visíveis, all: colunas que existiam }: coluna padrão criada depois da escolha aparece sozinha (o formato antigo, só a lista, não sabe quais são novas)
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
  } catch { /* JSON ruim: usa o padrão */ }
  return defaults;
}

export function saveVisible(store: Store | null, tableId: string, visible: string[], all?: string[]) {
  try { store?.setItem(key(tableId), JSON.stringify(all ? { v: visible, all } : visible)); } catch { /* cota/privado: ignora */ }
}
