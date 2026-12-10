import { describe, expect, it } from "vitest";
import { rangeSelect } from "@/lib/selection";

const order = ["a", "b", "c", "d", "e"];
describe("rangeSelect", () => {
  it("plain click toggles", () => {
    expect(rangeSelect(order, [], null, "b", false)).toEqual(["b"]);
    expect(rangeSelect(order, ["b"], "b", "b", false)).toEqual([]);
  });
  it("shift selects the range, in both directions", () => {
    expect(rangeSelect(order, ["b"], "b", "d", true)).toEqual(["b", "c", "d"]);
    expect(rangeSelect(order, ["d"], "d", "b", true)).toEqual(["d", "b", "c"]);
  });
  it("shift on a selected item deselects the range; without an anchor it is a plain click", () => {
    expect(rangeSelect(order, ["a", "b", "c", "d"], "a", "c", true)).toEqual(["d"]);
    expect(rangeSelect(order, [], null, "c", true)).toEqual(["c"]);
  });
});
