import { describe, expect, it } from "vitest";
import { slotsCard, sumSlots } from "@/app/(app)/dashboard/slots";

const syncedAt = "2026-12-09T12:00:00Z";
let seq = 0;
const page = (ads_limit: number | null, ads_running: number | null, extra: { fb_page_id?: string; blacklisted?: boolean; ads_volume_synced_at?: string | null } = {}) =>
  ({ fb_page_id: String(++seq), blacklisted: false, ads_limit, ads_running, ads_volume_synced_at: syncedAt, ...extra });

describe("sumSlots", () => {
  it("sums free slots and limit only for synced pages outside the blacklist", () => {
    const total = sumSlots([
      page(250, 40),
      page(100, 130), // above the limit: 0 free, as on the Pages screen
      page(250, 0, { blacklisted: true }),
      page(250, 10, { ads_volume_synced_at: null }),
      page(null, null), // database without an ads_running reading
    ]);
    expect(total).toEqual({ free: 210, limit: 350, pages: 2, unlimited: 0 });
  });

  it("a page without a reported limit counts among the pages, but neither reduces nor adds to the limit", () => {
    expect(sumSlots([page(250, 40), page(null, 7)])).toEqual({ free: 210, limit: 250, pages: 2, unlimited: 1 });
  });

  it("the same page seen by two profiles (one row per connection) counts once", () => {
    expect(sumSlots([page(250, 40, { fb_page_id: "10" }), page(250, 40, { fb_page_id: "10" })])).toEqual({ free: 210, limit: 250, pages: 1, unlimited: 0 });
  });

  it("blacklist is per row: the page comes in through the row outside the blacklist", () => {
    expect(sumSlots([page(250, 40, { fb_page_id: "10", blacklisted: true }), page(250, 40, { fb_page_id: "10" })])).toEqual({ free: 210, limit: 250, pages: 1, unlimited: 0 });
    expect(sumSlots([page(250, 40, { fb_page_id: "10", blacklisted: true }), page(250, 40, { fb_page_id: "10", ads_volume_synced_at: null })])).toBeNull();
  });

  it("rows of the same page with different volumes keep the one leaving fewer free", () => {
    expect(sumSlots([page(null, 7, { fb_page_id: "10" }), page(250, 200, { fb_page_id: "10" }), page(250, 40, { fb_page_id: "10" })])).toEqual({ free: 50, limit: 250, pages: 1, unlimited: 0 });
  });

  it("without a synced page (or only blacklisted ones) returns null", () => {
    expect(sumSlots([])).toBeNull();
    expect(sumSlots([page(250, 10, { ads_volume_synced_at: null }), page(250, 10, { blacklisted: true })])).toBeNull();
  });
});

describe("slotsCard", () => {
  it("null shows Não sincronizado", () => {
    expect(slotsCard(null)).toEqual({ value: "—", trend: "Não sincronizado" });
  });

  it("shows free / limit and the number of pages", () => {
    expect(slotsCard({ free: 1210, limit: 1350, pages: 3, unlimited: 0 })).toEqual({ value: "1.210 / 1.350", sub: "3 páginas", trend: undefined });
    expect(slotsCard({ free: 210, limit: 250, pages: 1, unlimited: 0 }).sub).toBe("1 página");
  });

  it("flags pages without a limit and, if all are, shows Sem limite", () => {
    expect(slotsCard({ free: 210, limit: 250, pages: 2, unlimited: 1 }).trend).toBe("1 sem limite");
    expect(slotsCard({ free: 0, limit: 0, pages: 2, unlimited: 2 })).toEqual({ value: "Sem limite", sub: "2 páginas", trend: undefined });
  });
});
