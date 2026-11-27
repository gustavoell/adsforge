import { createElement as h, Fragment } from "react";
import { describe, expect, it } from "vitest";
import { optionsOf } from "@/components/app/select";

describe("optionsOf (Select no lugar do <select> nativo)", () => {
  it("lê value, rótulo e disabled dos <option>, inclusive em lista e fragmento", () => {
    const opts = optionsOf([
      h("option", { key: "a", value: "" }, "Todos"),
      [h("option", { key: "b", value: "x" }, "Xis"), h("option", { key: "c", value: 3, disabled: true }, "Três")],
      h(Fragment, { key: "f" }, h("option", { value: "f" }, "Efe")),
      "texto solto",
    ]);
    expect(opts.map((o) => [o.value, o.label, !!o.disabled])).toEqual([["", "Todos", false], ["x", "Xis", false], ["3", "Três", true], ["f", "Efe", false]]);
  });
  it("sem value usa o texto da opção, como o navegador", () => {
    expect(optionsOf(h("option", null, "Hoje"))[0].value).toBe("Hoje");
  });
});
