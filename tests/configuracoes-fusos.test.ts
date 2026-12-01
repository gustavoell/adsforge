import { describe, expect, it } from "vitest";
import { POPULARES, fusoValido, listaFusos, rotuloFuso } from "@/app/(app)/configuracoes/fusos";

const jan = new Date("2026-01-15T12:00:00Z");

describe("rotuloFuso", () => {
  it("monta o rótulo da referência", () => {
    expect(rotuloFuso("America/Sao_Paulo", jan)).toBe("(UTC-03:00) Sao Paulo");
    expect(rotuloFuso("Asia/Kolkata", jan)).toBe("(UTC+05:30) Kolkata");
    expect(rotuloFuso("Europe/London", jan)).toBe("(UTC+00:00) London");
    expect(rotuloFuso("America/Argentina/Buenos_Aires", jan)).toBe("(UTC-03:00) Buenos Aires");
  });
  it("segue o horário de verão", () => {
    expect(rotuloFuso("Europe/London", new Date("2026-07-15T12:00:00Z"))).toBe("(UTC+01:00) London");
  });
});

describe("listaFusos", () => {
  const { populares, todos } = listaFusos(jan);
  it("20 populares válidos, na ordem da referência", () => {
    expect(populares.map((f) => f.tz)).toEqual(POPULARES);
    expect(populares).toHaveLength(20);
    expect(POPULARES.every(fusoValido)).toBe(true);
  });
  it("todos os fusos do Intl menos os populares, sem repetir, ordenados pelo rótulo", () => {
    const esperado = Intl.supportedValuesOf("timeZone").filter((tz) => !POPULARES.includes(tz));
    expect(new Set(todos.map((f) => f.tz))).toEqual(new Set(esperado));
    expect(todos).toHaveLength(esperado.length);
    expect(todos.some((f) => f.tz === "America/Sao_Paulo")).toBe(false);
    expect(todos.map((f) => f.rotulo)).toEqual([...todos.map((f) => f.rotulo)].sort((a, b) => a.localeCompare(b)));
  });
});

describe("fusoValido", () => {
  it("recusa nome desconhecido, vazio e longo demais", () => {
    expect(fusoValido("America/Sao_Paulo")).toBe(true);
    expect(fusoValido("Marte/Base")).toBe(false);
    expect(fusoValido("")).toBe(false);
    expect(fusoValido("a".repeat(65))).toBe(false);
  });
});
