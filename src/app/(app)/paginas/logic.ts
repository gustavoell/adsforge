// pure logic of the Pages screen (tested in tests/pages.test.ts)
import type { SortDir } from "@/lib/table";

// Status filter options in the reference order. AdsForge stores can_advertise and blacklisted:
// "Blacklist" filters by blacklisted and "Sem permissão de anunciante" by can_advertise; the others depend on per-account health, which the sync doesn't fetch yet.
export const STATUS_OPTIONS: readonly { value: string; label: string; dot: string; unavailable?: true }[] = [
  { value: "ok", label: "Sem problemas conhecidos", dot: "bg-emerald-500" },
  { value: "alguns", label: "Alguns problemas", dot: "bg-amber-500" },
  { value: "risco", label: "Em risco", dot: "bg-orange-500" },
  { value: "suspensa", label: "Suspensas", dot: "bg-red-500" },
  { value: "blacklist", label: "Blacklist", dot: "bg-red-900" },
  { value: "restrita", label: "Restritas pela Meta", dot: "bg-red-500" },
  { value: "sem_permissao", label: "Sem permissão de anunciante", dot: "bg-amber-500" },
  { value: "fora_lista", label: "Fora da lista da conta", dot: "bg-orange-500" },
  { value: "indisponivel", label: "Indisponíveis na conta", dot: "bg-orange-500" },
  { value: "sem_acesso", label: "Sem acesso por este perfil", dot: "bg-amber-500" },
  { value: "derrubada", label: "Derrubadas pela Meta", dot: "bg-red-500" },
];

export function matchesStatus(filter: string, canAdvertise: boolean, blacklisted = false): boolean {
  if (!filter) return true;
  if (filter === "blacklist") return blacklisted;
  if (filter === "sem_permissao") return !canAdvertise;
  return false; // shortcut: with no per-account health/block data, no page matches; change once the sync stores it
}

// "Aptas na conta" filter: with no account chosen (null) everything passes; with an account, only the pages Meta lists in promote_pages
export const matchesEligible = (eligible: ReadonlySet<string> | null, fbId: string) => !eligible || eligible.has(fbId);

// Pages table columns in the Columns menu (in display order; "ig" is hidden by default)
export const PAGE_COLUMNS = ["pagina", "slots", "status", "categoria", "acesso", "conexao", "origem", "ig"] as const;
export type PageColumnId = (typeof PAGE_COLUMNS)[number];
export const DEFAULT_COLUMNS: readonly PageColumnId[] = PAGE_COLUMNS.filter((c) => c !== "ig");

// "Slots Disponíveis" column: what the last ads_volume sync stored on the page (null = never synced)
export type Slots = { used: number; limit: number | null; free: number | null; syncedAt: string };

export function pageSlots(p: { ads_limit?: number | null; ads_running?: number | null; ads_volume_synced_at?: string | null } | undefined): Slots | null {
  if (!p?.ads_volume_synced_at || p.ads_running == null) return null;
  const limit = p.ads_limit ?? null;
  return { used: p.ads_running, limit, free: limit === null ? null : Math.max(0, limit - p.ads_running), syncedAt: p.ads_volume_synced_at };
}

// column sorting: no reported limit counts as unrestricted; not synced (null) always goes last
export const slotsSortValue = (s: Slots | null): number | null => (s ? s.free ?? Infinity : null);

export { PER_PAGE_OPTIONS } from "@/lib/table";

type Store = Pick<Storage, "getItem" | "setItem">;
export type SortState = { col: string; dir: SortDir } | null;
const storageKey = (id: string) => `adsforge:ordem:${id}`;

// sort order stored in the browser as in the reference; a column that no longer exists or a bad value = no sorting
export function readSort(store: Store | null, id: string, cols: string[]): SortState {
  try {
    const o = JSON.parse(store?.getItem(storageKey(id)) ?? "null");
    if (o && cols.includes(o.col) && (o.dir === "asc" || o.dir === "desc")) return { col: o.col, dir: o.dir };
  } catch { /* bad JSON */ }
  return null;
}

export function saveSort(store: Store | null, id: string, o: SortState) {
  try { store?.setItem(storageKey(id), JSON.stringify(o)); } catch { /* quota/private mode */ }
}

// reference cycle: ascending, descending, none
export const nextSort = (o: SortState, col: string): SortState => (o?.col !== col ? { col, dir: "asc" } : o.dir === "asc" ? { col, dir: "desc" } : null);
