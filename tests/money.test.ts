import { describe, expect, it } from "vitest";
import { fromMinorUnits, toMinorUnits } from "@/lib/meta/money";

describe("money", () => {
  it("converts to minor units", () => {
    expect(toMinorUnits(50, "BRL")).toBe(5000);
    expect(toMinorUnits(50.5, "USD")).toBe(5050);
    expect(toMinorUnits(500, "JPY")).toBe(500);
    expect(toMinorUnits(500, "CRC")).toBe(500);
  });
  it("rounds imprecise floats", () => {
    expect(toMinorUnits(1.15, "BRL")).toBe(115);
  });
  it("fromMinorUnits reverses it", () => {
    expect(fromMinorUnits(5050, "USD")).toBe(50.5);
    expect(fromMinorUnits(500, "JPY")).toBe(500);
  });
});
