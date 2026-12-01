import { describe, expect, it } from "vitest";
import { preferenciasSchema } from "@/app/(app)/configuracoes/preferencias-schema";

const ok = (v: unknown) => preferenciasSchema.safeParse(v).success;

describe("preferenciasSchema", () => {
  it("aceita cada campo sozinho e null", () => {
    expect(ok({ currency: "BRL" })).toBe(true);
    expect(ok({ currency: null })).toBe(true);
    expect(ok({ timezone: "Asia/Tokyo" })).toBe(true);
    expect(ok({ timezone: null })).toBe(true);
    expect(ok({ catalogImageId: "0b6f1c1e-3f4a-4c55-9b7e-2d7f0a9c1e11" })).toBe(true);
    expect(ok({ catalogImageId: null })).toBe(true);
  });
  it("recusa moeda fora da lista, fuso inválido, id que não é uuid, campo estranho e vazio", () => {
    expect(ok({ currency: "GBP" })).toBe(false);
    expect(ok({ timezone: "Marte/Base" })).toBe(false);
    expect(ok({ catalogImageId: "abc" })).toBe(false);
    expect(ok({ user_id: "x" })).toBe(false);
    expect(ok({})).toBe(false);
  });
});
