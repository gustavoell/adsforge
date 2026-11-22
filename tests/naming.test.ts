import { describe, expect, it } from "vitest";
import { formatMinor, renderName, unknownVars, type NameVars } from "@/lib/naming";

const vars: NameVars = { conta: "Loja 1", data: new Date(2026, 10, 22), n: 1, campanha_n: 3, conjunto_n: 2, anuncio_n: 4, criativo: "v1", objetivo: "vendas", pais: "BR" };

describe("renderName", () => {
  it("substitui variáveis", () => {
    expect(renderName("{conta} | {data} | C{campanha_n}", vars)).toEqual({ name: "Loja 1 | 22/11 | C3", truncated: false });
  });
  it("mantém variável desconhecida", () => {
    expect(renderName("{xyz} {n}", vars).name).toBe("{xyz} 1");
  });
  it("corta em 400 bytes sem partir caractere", () => {
    const r = renderName("é😀".repeat(100) + "x".repeat(50), vars); // >450 bytes
    expect(Buffer.byteLength(r.name)).toBeLessThanOrEqual(400);
    expect(r.truncated).toBe(true);
    expect(r.name).not.toContain("�");
    expect(r.name.endsWith("😀") || r.name.endsWith("é")).toBe(true);
  });
});

describe("fuso e grafemas", () => {
  const d = new Date("2026-11-23T01:30:00Z");
  it("{data} respeita o fuso", () => {
    expect(renderName("{data}", { ...vars, data: d }).name).toBe("22/11");
    expect(renderName("{data}", { ...vars, data: d, timeZone: "UTC" }).name).toBe("23/11");
  });
  it("não parte emoji ZWJ", () => {
    const fam = "👨‍👩‍👧";
    for (let pad = 380; pad <= 400; pad++) {
      const r = renderName("x".repeat(pad) + fam.repeat(3), vars);
      expect(Buffer.byteLength(r.name)).toBeLessThanOrEqual(400);
      const tail = r.name.slice(pad);
      expect(tail.split(fam).join("")).toBe("");
    }
  });
});

describe("unknownVars", () => {
  it("lista só as desconhecidas", () => {
    expect(unknownVars("{xyz} {n}")).toEqual(["xyz"]);
  });
});

describe("formatMinor", () => {
  it("divide por 100", () => {
    expect(formatMinor(12345, "BRL").replace(/\s/g, " ")).toBe("R$ 123,45");
  });
  it("moeda sem decimais divide por 1", () => {
    expect(formatMinor(1500, "JPY")).toContain("1.500");
  });
  it("nulo vira traço", () => {
    expect(formatMinor(null, "BRL")).toBe("—");
  });
});
