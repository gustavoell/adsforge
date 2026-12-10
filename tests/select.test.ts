import { createElement as h, Fragment } from "react";
import { describe, expect, it } from "vitest";
import { optionsOf } from "@/components/app/select";

describe("optionsOf (Select in place of the native <select>)", () => {
  it("reads value, label and disabled from <option>, including inside arrays and fragments", () => {
    const opts = optionsOf([
      h("option", { key: "a", value: "" }, "Todos"),
      [h("option", { key: "b", value: "x" }, "Xis"), h("option", { key: "c", value: 3, disabled: true }, "Três")],
      h(Fragment, { key: "f" }, h("option", { value: "f" }, "Efe")),
      "texto solto",
    ]);
    expect(opts.map((o) => [o.value, o.label, !!o.disabled])).toEqual([["", "Todos", false], ["x", "Xis", false], ["3", "Três", true], ["f", "Efe", false]]);
  });
  it("without a value it uses the option text, like the browser", () => {
    expect(optionsOf(h("option", null, "Hoje"))[0].value).toBe("Hoje");
  });
});
