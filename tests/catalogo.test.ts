import { describe, expect, it } from "vitest";
import { filtrarCatalogos, mensagemCatalogo, validarNomeCatalogo, type Catalogo } from "@/lib/meta/catalog-rules";

const rows: Catalogo[] = [
  { id: "111", name: "Loja Verão", bmId: "b1", bmName: "BM 1", products: 3 },
  { id: "222", name: "Outlet", bmId: "b2", bmName: "BM 2", products: null },
];

describe("catálogo", () => {
  it("valida o nome", () => {
    expect(validarNomeCatalogo("   ")).toMatch(/Informe/);
    expect(validarNomeCatalogo("a".repeat(101))).toMatch(/100/);
    expect(validarNomeCatalogo(` ${"a".repeat(100)} `)).toBeNull();
  });
  it("filtra por nome, ID e BM", () => {
    expect(filtrarCatalogos(rows, "verão", "").map((r) => r.id)).toEqual(["111"]);
    expect(filtrarCatalogos(rows, "22", "").map((r) => r.id)).toEqual(["222"]);
    expect(filtrarCatalogos(rows, "", "b1").map((r) => r.id)).toEqual(["111"]);
    expect(filtrarCatalogos(rows, "outlet", "b1")).toEqual([]);
  });
  it("traduz erro de permissão sem vazar o código", () => {
    expect(mensagemCatalogo({ kind: "permission", userMessage: "(#200) x" })).toMatch(/catalog_management/);
    expect(mensagemCatalogo({ kind: "invalid", userMessage: "Nome inválido" })).toBe("Nome inválido");
    expect(mensagemCatalogo(new Error("boom"))).toBe("Falha ao falar com a Meta.");
  });
});
