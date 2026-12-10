import { describe, expect, it } from "vitest";
import { applyColumns, visibleCount, timeAgo } from "@/app/(app)/catalogo/logic";
import type { CatalogListItem } from "@/lib/meta/catalog-rules";

const rows: CatalogListItem[] = [
  { id: "1", name: "Loja Verão", bmId: "b1", bmName: "BM 1", products: 3, pixels: [{ id: "p", name: "Pixel A" }] },
  { id: "2", name: "Outlet", bmId: "b2", bmName: "BM 2", products: null, pixels: [] },
  { id: "3", name: "Atacado", bmId: "b1", bmName: "BM 1", products: 10, pixels: [] },
];
const ids = (r: CatalogListItem[]) => r.map((c) => c.id);

describe("catalog: screen", () => {
  it("counter in the reference texts", () => {
    expect(visibleCount(1, 1)).toBe("1 catálogo");
    expect(visibleCount(0, 0)).toBe("Nenhum catálogo");
    expect(visibleCount(0, 1)).toBe("Nenhum de 1 catálogo");
    expect(visibleCount(2, 5)).toBe("2 de 5 catálogos");
  });
  it("updated ago", () => {
    expect(timeAgo(20_000)).toBe("há menos de um minuto");
    expect(timeAgo(60_000)).toBe("há 1 minuto");
    expect(timeAgo(50 * 60_000)).toBe("há cerca de 1 hora");
    expect(timeAgo(5 * 3_600_000)).toBe("há cerca de 5 horas");
    expect(timeAgo(3 * 86_400_000)).toBe("há 3 dias");
  });
  it("filters by values and condition and sorts", () => {
    expect(ids(applyColumns(rows, { bm: { values: ["BM 1"] } }, null))).toEqual(["1", "3"]);
    expect(ids(applyColumns(rows, { nome: { condition: { op: "Começa com", v: "lo", v2: "" } } }, null))).toEqual(["1"]);
    expect(ids(applyColumns(rows, { produtos: { condition: { op: "Entre", v: "2", v2: "5" } } }, null))).toEqual(["1"]);
    expect(ids(applyColumns(rows, { produtos: { condition: { op: "Maior que", v: "", v2: "" } } }, null))).toEqual(["1", "2", "3"]);
    expect(ids(applyColumns(rows, { pixels: { condition: { op: "Está vazio", v: "", v2: "" } } }, null))).toEqual(["2", "3"]);
    expect(ids(applyColumns(rows, {}, { col: "nome", dir: "asc" }))).toEqual(["3", "1", "2"]);
    expect(ids(applyColumns(rows, {}, { col: "produtos", dir: "desc" }))).toEqual(["3", "1", "2"]);
  });
});
