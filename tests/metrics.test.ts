import { describe, expect, it } from "vitest";
import { aggregate } from "@/lib/metrics";

describe("aggregate", () => {
  it("sums accounts of the same currency and recomputes CTR/CPC from the totals", () => {
    const [b] = aggregate([
      { currency: "BRL", rows: [{ date_start: "2026-11-01", spend: "10", impressions: "1000", clicks: "10", actions: [{ action_type: "purchase", value: "2" }] }] },
      { currency: "BRL", rows: [{ date_start: "2026-11-01", spend: "30", impressions: "3000", clicks: "30", actions: [{ action_type: "purchase", value: "2" }, { action_type: "link_click", value: "9" }] }, { date_start: "2026-11-02", spend: "10" }] },
    ]);
    expect(b).toMatchObject({ currency: "BRL", accountCount: 2, spend: 50, impressions: 4000, clicks: 40, ctr: 1, cpc: 1.25, results: 4, costPerResult: 12.5 });
    expect(b.days).toEqual([{ day: "2026-11-01", spend: 40 }, { day: "2026-11-02", spend: 10 }]);
  });
  it("does not mix currencies: one block per currency, in order", () => {
    const r = aggregate([{ currency: "USD", rows: [{ spend: "5" }] }, { currency: "BRL", rows: [{ spend: "7" }] }]);
    expect(r.map((b) => [b.currency, b.spend])).toEqual([["BRL", 7], ["USD", 5]]);
  });
  it("without data: null ratios and no division by zero", () => {
    const [b] = aggregate([{ currency: "BRL", rows: [] }]);
    expect(b).toMatchObject({ spend: 0, ctr: null, cpc: null, results: null, costPerResult: null, days: [] });
    expect(aggregate([])).toEqual([]);
  });
  it("result uses purchase before lead", () => {
    const [b] = aggregate([{ currency: "BRL", rows: [{ spend: "10", actions: [{ action_type: "lead", value: "9" }, { action_type: "omni_purchase", value: "1" }] }] }]);
    expect(b.results).toBe(1);
  });
});
