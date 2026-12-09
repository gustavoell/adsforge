import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Tabela, type Coluna } from "@/app/(app)/paginas/tabela";

type Linha = { id: string };
const html = (columns: Coluna<Linha>[]) => renderToStaticMarkup(createElement(Tabela<Linha>, {
  id: "t", columns, rows: [{ id: "1" }], rowKey: (r) => r.id, selected: [], onSelectedChange: () => {}, empty: null,
}));

// o extra do cabeçalho (ex.: a dica de Slots Disponíveis) não pode sumir quando a coluna também ordena
describe("Tabela de Páginas: cabeçalho", () => {
  it("mostra o extra com e sem ordenação", () => {
    const extra = createElement("span", { "data-teste": "extra" });
    expect(html([{ id: "a", header: "A", cell: () => "x", extra, sortValue: () => 1 }])).toContain('data-teste="extra"');
    expect(html([{ id: "a", header: "A", cell: () => "x", extra }])).toContain('data-teste="extra"');
  });
});
