import { describe, expect, it } from "vitest";
import { parseRange } from "@/app/(app)/campanhas/range";

const hoje = new Date("2026-11-22T12:00:00Z");
describe("parseRange", () => {
  it("aceita intervalo válido", () => expect(parseRange("2026-11-01", "2026-11-22", hoje)).toEqual({ since: "2026-11-01", until: "2026-11-22" }));
  it("rejeita invertido, futuro, inexistente e lixo", () => {
    expect(parseRange("2026-11-10", "2026-11-01", hoje)).toBeNull();
    expect(parseRange("2026-11-01", "2026-11-23", hoje)).toBeNull();
    expect(parseRange("2026-02-31", "2026-03-01", hoje)).toBeNull();
    expect(parseRange("x", undefined, hoje)).toBeNull();
  });
});
