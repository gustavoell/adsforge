import { describe, expect, it } from "vitest";
import { monthlyHistory, barWidth } from "@/app/(app)/configuracoes/pagamento/history";

describe("monthlyHistory", () => {
  // December 1st at 01:00 UTC is still November 30 in São Paulo
  const now = new Date("2026-12-01T01:00:00Z");

  it("12 months up to the current one in São Paulo, oldest to current, empty ones counting 0", () => {
    const h = monthlyHistory([], now);
    expect(h).toHaveLength(12);
    expect(h[0]).toEqual({ year: 2025, month: 12, n: 0 });
    expect(h[11]).toEqual({ year: 2026, month: 11, n: 0 });
  });

  it("sums only the ads of each month and ignores months outside the window", () => {
    const h = monthlyHistory([
      { day: "2026-11-02", level: "ad", n: "3" },
      { day: "2026-11-30", level: "ad", n: 4 },
      { day: "2026-11-30", level: "campaign", n: 9 },
      { day: "2025-12-01", level: "ad", n: 1 },
      { day: "2025-11-30", level: "ad", n: 50 },
    ], now);
    expect(h[11].n).toBe(7);
    expect(h[0].n).toBe(1);
    expect(h.reduce((s, m) => s + m.n, 0)).toBe(8);
  });

  it("crosses the year inside the window", () => {
    const h = monthlyHistory([], new Date("2026-03-15T12:00:00Z"));
    expect(h.map((m) => `${m.month}/${m.year}`)).toEqual(["4/2025", "5/2025", "6/2025", "7/2025", "8/2025", "9/2025", "10/2025", "11/2025", "12/2025", "1/2026", "2/2026", "3/2026"]);
  });
});

describe("barWidth", () => {
  it("proportional to the largest month, 2% minimum with any ad, 0 with none", () => {
    expect(barWidth(50, 100)).toBe(50);
    expect(barWidth(1, 1000)).toBe(2);
    expect(barWidth(0, 1000)).toBe(0);
    expect(barWidth(0, 0)).toBe(0);
  });
});
