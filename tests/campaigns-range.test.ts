import { describe, expect, it } from "vitest";
import { parseRange } from "@/app/(app)/campanhas/range";

const today = new Date("2026-11-22T12:00:00Z");
describe("parseRange", () => {
  it("accepts a valid range", () => expect(parseRange("2026-11-01", "2026-11-22", today)).toEqual({ since: "2026-11-01", until: "2026-11-22" }));
  it("rejects inverted, future, nonexistent and garbage", () => {
    expect(parseRange("2026-11-10", "2026-11-01", today)).toBeNull();
    expect(parseRange("2026-11-01", "2026-11-23", today)).toBeNull();
    expect(parseRange("2026-02-31", "2026-03-01", today)).toBeNull();
    expect(parseRange("x", undefined, today)).toBeNull();
  });
});
