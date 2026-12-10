import { describe, expect, it } from "vitest";
import { POPULAR_TIMEZONES, isValidTimezone, listTimezones, timezoneLabel } from "@/app/(app)/configuracoes/timezones";

const jan = new Date("2026-01-15T12:00:00Z");

describe("timezoneLabel", () => {
  it("builds the reference label", () => {
    expect(timezoneLabel("America/Sao_Paulo", jan)).toBe("(UTC-03:00) Sao Paulo");
    expect(timezoneLabel("Asia/Kolkata", jan)).toBe("(UTC+05:30) Kolkata");
    expect(timezoneLabel("Europe/London", jan)).toBe("(UTC+00:00) London");
    expect(timezoneLabel("America/Argentina/Buenos_Aires", jan)).toBe("(UTC-03:00) Buenos Aires");
  });
  it("follows daylight saving time", () => {
    expect(timezoneLabel("Europe/London", new Date("2026-07-15T12:00:00Z"))).toBe("(UTC+01:00) London");
  });
});

describe("listTimezones", () => {
  const { popular, all } = listTimezones(jan);
  it("20 valid popular ones, in the reference order", () => {
    expect(popular.map((f) => f.tz)).toEqual(POPULAR_TIMEZONES);
    expect(popular).toHaveLength(20);
    expect(POPULAR_TIMEZONES.every(isValidTimezone)).toBe(true);
  });
  it("every Intl timezone except the popular ones, without repeats, sorted by label", () => {
    const expected = Intl.supportedValuesOf("timeZone").filter((tz) => !POPULAR_TIMEZONES.includes(tz));
    expect(new Set(all.map((f) => f.tz))).toEqual(new Set(expected));
    expect(all).toHaveLength(expected.length);
    expect(all.some((f) => f.tz === "America/Sao_Paulo")).toBe(false);
    expect(all.map((f) => f.label)).toEqual([...all.map((f) => f.label)].sort((a, b) => a.localeCompare(b)));
  });
});

describe("isValidTimezone", () => {
  it("rejects unknown, empty and too long names", () => {
    expect(isValidTimezone("America/Sao_Paulo")).toBe(true);
    expect(isValidTimezone("Marte/Base")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
    expect(isValidTimezone("a".repeat(65))).toBe(false);
  });
});
