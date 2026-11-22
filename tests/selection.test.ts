import { describe, expect, it } from "vitest";
import { rangeSelect } from "@/lib/selection";

const order = ["a", "b", "c", "d", "e"];
describe("rangeSelect", () => {
  it("clique simples alterna", () => {
    expect(rangeSelect(order, [], null, "b", false)).toEqual(["b"]);
    expect(rangeSelect(order, ["b"], "b", "b", false)).toEqual([]);
  });
  it("shift marca o intervalo, nos dois sentidos", () => {
    expect(rangeSelect(order, ["b"], "b", "d", true)).toEqual(["b", "c", "d"]);
    expect(rangeSelect(order, ["d"], "d", "b", true)).toEqual(["d", "b", "c"]);
  });
  it("shift sobre item marcado desmarca o intervalo; sem âncora vira clique simples", () => {
    expect(rangeSelect(order, ["a", "b", "c", "d"], "a", "c", true)).toEqual(["d"]);
    expect(rangeSelect(order, [], null, "c", true)).toEqual(["c"]);
  });
});
