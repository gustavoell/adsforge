import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PagesTable, type TableColumn } from "@/app/(app)/paginas/pages-table";

type Row = { id: string };
const html = (columns: TableColumn<Row>[]) => renderToStaticMarkup(createElement(PagesTable<Row>, {
  id: "t", columns, rows: [{ id: "1" }], rowKey: (r) => r.id, selected: [], onSelectedChange: () => {}, empty: null,
}));

// the header extra (e.g. the Slots Disponíveis tip) must not disappear when the column is also sortable
describe("Pages table: header", () => {
  it("shows the extra with and without sorting", () => {
    const extra = createElement("span", { "data-teste": "extra" });
    expect(html([{ id: "a", header: "A", cell: () => "x", extra, sortValue: () => 1 }])).toContain('data-teste="extra"');
    expect(html([{ id: "a", header: "A", cell: () => "x", extra }])).toContain('data-teste="extra"');
  });
});
