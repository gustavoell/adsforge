import { describe, expect, it } from "vitest";
import { aggregateRatings, formatRating, nextStar, ratingSummary } from "@/app/(app)/tutoriais/ratings";

describe("ratingSummary", () => {
  it("average with one decimal and a comma, singular and plural", () => {
    expect(ratingSummary(5, 2)).toBe("5,0 · 2 avaliações");
    expect(ratingSummary(4, 1)).toBe("4,0 · 1 avaliação");
    expect(ratingSummary(11 / 3, 3)).toBe("3,7 · 3 avaliações");
  });
  it("no ratings invites to rate", () => {
    expect(ratingSummary(0, 0)).toBe("Seja o primeiro a avaliar");
  });
  it("formatRating", () => expect(formatRating(4.25)).toBe("4,3"));
});

describe("aggregateRatings", () => {
  it("average and count per video", () => {
    expect(aggregateRatings([{ slug: "a", stars: 5 }, { slug: "a", stars: 4 }, { slug: "b", stars: 1 }])).toEqual({
      a: { average: 4.5, total: 2 },
      b: { average: 1, total: 1 },
    });
    expect(aggregateRatings([])).toEqual({});
  });
});

describe("nextStar", () => {
  it("arrows move and stay clamped to 1..5", () => {
    expect(nextStar(3, "ArrowRight")).toBe(4);
    expect(nextStar(3, "ArrowUp")).toBe(4);
    expect(nextStar(5, "ArrowRight")).toBe(5);
    expect(nextStar(3, "ArrowLeft")).toBe(2);
    expect(nextStar(1, "ArrowDown")).toBe(1);
    expect(nextStar(0, "ArrowRight")).toBe(1);
    expect(nextStar(0, "ArrowLeft")).toBe(1);
  });
  it("Home and End; other keys don't move", () => {
    expect(nextStar(3, "Home")).toBe(1);
    expect(nextStar(2, "End")).toBe(5);
    expect(nextStar(2, "Enter")).toBeNull();
  });
});
