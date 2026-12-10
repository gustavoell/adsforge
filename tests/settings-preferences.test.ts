import { describe, expect, it } from "vitest";
import { preferencesSchema } from "@/app/(app)/configuracoes/preferences-schema";

const ok = (v: unknown) => preferencesSchema.safeParse(v).success;

describe("preferencesSchema", () => {
  it("accepts each field alone and null", () => {
    expect(ok({ currency: "BRL" })).toBe(true);
    expect(ok({ currency: null })).toBe(true);
    expect(ok({ timezone: "Asia/Tokyo" })).toBe(true);
    expect(ok({ timezone: null })).toBe(true);
    expect(ok({ catalogImageId: "0b6f1c1e-3f4a-4c55-9b7e-2d7f0a9c1e11" })).toBe(true);
    expect(ok({ catalogImageId: null })).toBe(true);
  });
  it("rejects a currency outside the list, an invalid timezone, a non-uuid id, an unknown field and empty", () => {
    expect(ok({ currency: "GBP" })).toBe(false);
    expect(ok({ timezone: "Marte/Base" })).toBe(false);
    expect(ok({ catalogImageId: "abc" })).toBe(false);
    expect(ok({ user_id: "x" })).toBe(false);
    expect(ok({})).toBe(false);
  });
});
