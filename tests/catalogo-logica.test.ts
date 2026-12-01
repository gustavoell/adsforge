import { describe, expect, it } from "vitest";
import { aplicarColunas, contador, ha } from "@/app/(app)/catalogo/logica";
import type { Catalogo } from "@/lib/meta/catalog-rules";

const rows: Catalogo[] = [
  { id: "1", name: "Loja Verão", bmId: "b1", bmName: "BM 1", products: 3, pixels: [{ id: "p", name: "Pixel A" }] },
  { id: "2", name: "Outlet", bmId: "b2", bmName: "BM 2", products: null, pixels: [] },
  { id: "3", name: "Atacado", bmId: "b1", bmName: "BM 1", products: 10, pixels: [] },
];
const ids = (r: Catalogo[]) => r.map((c) => c.id);

describe("catálogo: tela", () => {
  it("contador nos textos da referência", () => {
    expect(contador(1, 1)).toBe("1 catálogo");
    expect(contador(0, 0)).toBe("Nenhum catálogo");
    expect(contador(0, 1)).toBe("Nenhum de 1 catálogo");
    expect(contador(2, 5)).toBe("2 de 5 catálogos");
  });
  it("atualizado há", () => {
    expect(ha(20_000)).toBe("há menos de um minuto");
    expect(ha(60_000)).toBe("há 1 minuto");
    expect(ha(50 * 60_000)).toBe("há cerca de 1 hora");
    expect(ha(5 * 3_600_000)).toBe("há cerca de 5 horas");
    expect(ha(3 * 86_400_000)).toBe("há 3 dias");
  });
  it("filtra por valores e condição e ordena", () => {
    expect(ids(aplicarColunas(rows, { bm: { valores: ["BM 1"] } }, null))).toEqual(["1", "3"]);
    expect(ids(aplicarColunas(rows, { nome: { cond: { op: "Começa com", v: "lo", v2: "" } } }, null))).toEqual(["1"]);
    expect(ids(aplicarColunas(rows, { produtos: { cond: { op: "Entre", v: "2", v2: "5" } } }, null))).toEqual(["1"]);
    expect(ids(aplicarColunas(rows, { produtos: { cond: { op: "Maior que", v: "", v2: "" } } }, null))).toEqual(["1", "2", "3"]);
    expect(ids(aplicarColunas(rows, { pixels: { cond: { op: "Está vazio", v: "", v2: "" } } }, null))).toEqual(["2", "3"]);
    expect(ids(aplicarColunas(rows, {}, { col: "nome", dir: "asc" }))).toEqual(["3", "1", "2"]);
    expect(ids(aplicarColunas(rows, {}, { col: "produtos", dir: "desc" }))).toEqual(["3", "1", "2"]);
  });
});
