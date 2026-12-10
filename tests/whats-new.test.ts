import { describe, expect, it } from "vitest";
import { WHATS_NEW, formatReleaseDate } from "@/components/whats-new";

describe("WHATS_NEW", () => {
  it("versions in x.y.z format, no repeats, newest to oldest", () => {
    const versions = WHATS_NEW.map((v) => v.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (const v of versions) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    const dates = WHATS_NEW.map((v) => Date.parse(v.date));
    for (const d of dates) expect(Number.isNaN(d)).toBe(false);
    for (let i = 1; i < dates.length; i++) expect(dates[i]).toBeLessThan(dates[i - 1]);
  });

  it("each version has 1 to 3 highlights, all new, and non-empty groups", () => {
    for (const v of WHATS_NEW) {
      expect(v.highlights.length).toBeGreaterThanOrEqual(1);
      expect(v.highlights.length).toBeLessThanOrEqual(3);
      for (const d of v.highlights) expect(d.kind).toBe("novo");
      for (const g of v.groups) expect(g.items.length).toBeGreaterThan(0);
    }
  });

  it("no text mentions the other tool or unavailable features", () => {
    const texts = WHATS_NEW.flatMap((v) => [...v.highlights, ...v.groups.flatMap((g) => [{ title: g.area, text: "" }, ...g.items])]).flatMap((i) => [i.title, i.text]).join(" ");
    expect(texts).not.toMatch(/directads|refer[eê]ncia|proxy/i);
  });

  it("date in Brazilian long format, in the São Paulo time zone", () => {
    expect(formatReleaseDate("2026-12-01T14:01:50-03:00")).toBe("1 de dezembro de 2026 às 14:01");
  });
});
