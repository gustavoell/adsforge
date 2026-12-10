import { describe, expect, it } from "vitest";
import { filterCatalogs, catalogErrorMessage, validateCatalogName, type CatalogListItem } from "@/lib/meta/catalog-rules";

const rows: CatalogListItem[] = [
  { id: "111", name: "Loja Verão", bmId: "b1", bmName: "BM 1", products: 3 },
  { id: "222", name: "Outlet", bmId: "b2", bmName: "BM 2", products: null },
];

describe("catalog", () => {
  it("validates the name", () => {
    expect(validateCatalogName("   ")).toMatch(/Informe/);
    expect(validateCatalogName("a".repeat(101))).toMatch(/100/);
    expect(validateCatalogName(` ${"a".repeat(100)} `)).toBeNull();
  });
  it("filters by name, ID and BM", () => {
    expect(filterCatalogs(rows, "verão", "").map((r) => r.id)).toEqual(["111"]);
    expect(filterCatalogs(rows, "22", "").map((r) => r.id)).toEqual(["222"]);
    expect(filterCatalogs(rows, "", "b1").map((r) => r.id)).toEqual(["111"]);
    expect(filterCatalogs(rows, "outlet", "b1")).toEqual([]);
  });
  it("translates a permission error without leaking the code", () => {
    expect(catalogErrorMessage({ kind: "permission", userMessage: "(#200) x" })).toMatch(/catalog_management/);
    expect(catalogErrorMessage({ kind: "invalid", userMessage: "Nome inválido" })).toBe("Nome inválido");
    expect(catalogErrorMessage(new Error("boom"))).toBe("Falha ao falar com a Meta.");
  });
});
