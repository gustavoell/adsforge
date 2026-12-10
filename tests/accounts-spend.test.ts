import { describe, expect, it } from "vitest";
import { compactNumber, spendOfDay, wholeCurrency } from "@/app/(app)/contas/spend";

describe("spendOfDay", () => {
  const now = new Date("2026-12-01T12:00:00Z"); // 09:00 in São Paulo, 21:00 in Tokyo
  it("read today in the account timezone: shown", () => {
    expect(spendOfDay(1234, "2026-12-01T04:00:00Z", "America/Sao_Paulo", now)).toBe(1234); // 01:00 SP today
  });
  it("read yesterday in the account timezone: hidden", () => {
    expect(spendOfDay(1234, "2026-12-01T02:00:00Z", "America/Sao_Paulo", now)).toBeNull(); // 23:00 SP yesterday
    expect(spendOfDay(1234, "2026-11-30T14:00:00Z", "Asia/Tokyo", now)).toBeNull(); // 23:00 on 11/30 in Tokyo
  });
  it("no value, no reading or invalid timezone (falls back to UTC)", () => {
    expect(spendOfDay(null, "2026-12-01T10:00:00Z", "UTC", now)).toBeNull();
    expect(spendOfDay(5, null, "UTC", now)).toBeNull();
    expect(spendOfDay(5, "2026-12-01T00:30:00Z", "Fuso/Invalido", now)).toBe(5);
  });
});

describe("wholeCurrency", () => {
  const formatted = (m: number | null, c: string | null) => wholeCurrency(m, c).replace(/\s/g, " "); // Intl uses a non-breaking space
  it("no decimal places in the account currency", () => {
    expect(formatted(23249, "USD")).toBe("US$ 232");
    expect(formatted(0, "BRL")).toBe("R$ 0");
    expect(formatted(492400, "USD")).toBe("US$ 4.924");
    expect(formatted(500, "JPY")).toMatch(/500/);
    expect(formatted(null, "BRL")).toBe("—");
  });
});

describe("compactNumber", () => {
  it("K and M like the reference", () => {
    expect([0, 999, 1000, 4321, 999_949, 1_234_567, 2_000_000].map(compactNumber)).toEqual(["0", "999", "1K", "4.3K", "999.9K", "1.2M", "2M"]);
  });
});
