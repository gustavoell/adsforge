// Dashboard "Slots de página" card (tests/dashboard-slots.test.ts): the same volume the Pages screen shows
import type { Page } from "@/lib/db-types";
import { pageSlots, type Slots } from "../paginas/logic";

export type SlotRow = Pick<Page, "fb_page_id" | "blacklisted" | "ads_limit" | "ads_running" | "ads_volume_synced_at">;
export type SlotTotals = { free: number; limit: number; pages: number; unlimited: number };

// only synced pages outside the blacklist; a page with no limit reported by Meta does not restrict,
// so it counts among the pages but not in free/limit. null = no synced page.
// pages has one row per connection and the sync writes the same volume to all of them: each fb_page_id counts once,
// using the row that leaves the fewest free (same rule as aggregateVolume: never more than some account can publish)
export function sumSlots(pages: readonly SlotRow[]): SlotTotals | null {
  const byPage = new Map<string, Slots>();
  for (const p of pages) {
    if (p.blacklisted) continue;
    const s = pageSlots(p);
    if (!s) continue;
    const current = byPage.get(p.fb_page_id);
    if (!current || (s.free ?? Infinity) < (current.free ?? Infinity)) byPage.set(p.fb_page_id, s);
  }
  if (!byPage.size) return null;
  const totals: SlotTotals = { free: 0, limit: 0, pages: byPage.size, unlimited: 0 };
  for (const s of byPage.values()) {
    if (s.limit === null) totals.unlimited++;
    else { totals.limit += s.limit; totals.free += s.free ?? 0; }
  }
  return totals;
}

const n = (x: number) => x.toLocaleString("pt-BR");

export function slotsCard(s: SlotTotals | null): { value: string; sub?: string; trend?: string } {
  if (!s) return { value: "—", trend: "Não sincronizado" };
  return {
    value: s.unlimited === s.pages ? "Sem limite" : `${n(s.free)} / ${n(s.limit)}`,
    sub: s.pages === 1 ? "1 página" : `${n(s.pages)} páginas`,
    trend: s.unlimited && s.unlimited < s.pages ? `${n(s.unlimited)} sem limite` : undefined,
  };
}
