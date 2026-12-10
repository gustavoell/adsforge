// Marketing API ads-per-page limit: GET /act_{id}/ads_volume?show_breakdown_by_actor=true
// returns one row per page (actor_id is always the page ID) with the current usage and limit.
export type AdsVolumeRow = {
  actor_id?: unknown;
  ads_running_or_in_review_count?: unknown;
  limit_on_ads_running_or_in_review?: unknown;
  ad_limit_set_by_page_admin?: unknown;
  ads_running_or_in_review_count_subject_to_limit_set_by_page?: unknown;
};

export const ADS_VOLUME_FIELDS = [
  "actor_id",
  "ads_running_or_in_review_count",
  "limit_on_ads_running_or_in_review",
  "ad_limit_set_by_page_admin",
  "ads_running_or_in_review_count_subject_to_limit_set_by_page",
].join(",");

export type PageVolume = { running: number; limit: number | null };

const toInt = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const freeSlots = (v: PageVolume) => (v.limit === null ? Infinity : v.limit - v.running);

// Each row may carry two limits, each with its own count: Meta's and the one the page admin set
// for the account's BM (the latter's count applies to the group of accounts). The same page also shows up in several accounts.
// The usage/limit pair leaving the fewest free slots wins, so it never shows more than some account can publish;
// with no limit anywhere, the highest usage seen wins with a null limit.
export function aggregateVolume(responses: AdsVolumeRow[][]): Map<string, PageVolume> {
  const out = new Map<string, PageVolume>();
  for (const rows of responses) {
    for (const l of rows) {
      const id = typeof l.actor_id === "string" && /^\d+$/.test(l.actor_id) ? l.actor_id : null;
      const running = toInt(l.ads_running_or_in_review_count);
      if (!id || running === null) continue;
      const candidates: PageVolume[] = [{ running, limit: toInt(l.limit_on_ads_running_or_in_review) }];
      const adminLimit = toInt(l.ad_limit_set_by_page_admin);
      const adminUsage = toInt(l.ads_running_or_in_review_count_subject_to_limit_set_by_page);
      if (adminLimit !== null && adminUsage !== null) candidates.push({ running: adminUsage, limit: adminLimit });
      for (const c of candidates) {
        const current = out.get(id);
        if (!current) out.set(id, c);
        else if (freeSlots(c) < freeSlots(current) || (c.limit === null && current.limit === null && c.running > current.running)) out.set(id, c);
      }
    }
  }
  return out;
}
