import { describe, expect, it } from "vitest";
import { loadVisible, paginate, saveVisible, sortRows } from "@/lib/table";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("paginate", () => {
  it("computes the range and page count", () => {
    expect(paginate(120, 2, 50)).toEqual({ page: 2, pages: 3, start: 50, end: 100, from: 51, to: 100 });
    expect(paginate(120, 3, 50)).toMatchObject({ from: 101, to: 120 });
  });
  it("empty becomes 0 to 0 and the page is clamped", () => {
    expect(paginate(0, 5, 25)).toEqual({ page: 1, pages: 1, start: 0, end: 0, from: 0, to: 0 });
    expect(paginate(30, 99, 25).page).toBe(2);
    expect(paginate(30, -3, 25).page).toBe(1);
  });
});

describe("sortRows", () => {
  const rows = [{ n: "b", v: 10 }, { n: "a", v: 2 }, { n: "", v: null }, { n: "c", v: 33 }];
  it("numbers sort as numbers, empty always last", () => {
    expect(sortRows(rows, (r) => r.v, "asc").map((r) => r.v)).toEqual([2, 10, 33, null]);
    expect(sortRows(rows, (r) => r.v, "desc").map((r) => r.v)).toEqual([33, 10, 2, null]);
  });
  it("text sorts in pt-BR and no dir keeps the original order without mutating", () => {
    expect(sortRows(rows, (r) => r.n, "asc").map((r) => r.n)).toEqual(["a", "b", "c", ""]);
    expect(sortRows(rows, (r) => r.n, null)).toEqual(rows);
    expect(rows[0].n).toBe("b");
  });
});

describe("visible columns", () => {
  const all = ["a", "b", "c"];
  it("with nothing saved uses the default", () => expect(loadVisible(mem(), "t", all, ["a", "b"])).toEqual(["a", "b"]));
  it("saves and restores per table, in column order", () => {
    const s = mem();
    saveVisible(s, "t1", ["c", "a"]);
    expect(loadVisible(s, "t1", all, ["a"])).toEqual(["a", "c"]);
    expect(loadVisible(s, "t2", all, ["a"])).toEqual(["a"]);
  });
  it("discards columns that no longer exist, bad JSON and missing storage", () => {
    const s = mem();
    saveVisible(s, "t", ["x"]);
    expect(loadVisible(s, "t", all, ["b"])).toEqual(["b"]);
    s.setItem("adsforge:colunas:t", "{ruim");
    expect(loadVisible(s, "t", all, ["b"])).toEqual(["b"]);
    expect(loadVisible(null, "t", all, ["b"])).toEqual(["b"]);
  });
  it("a new default column (not among those that existed when saved) shows up; one the user hid stays hidden", () => {
    const s = mem();
    saveVisible(s, "t", ["a"], ["a", "b"]);
    expect(loadVisible(s, "t", ["a", "b", "c", "d"], ["a", "b", "c"])).toEqual(["a", "c"]);
    saveVisible(s, "t", ["a"]); // old format: without knowing what is new, only the saved ones remain
    expect(loadVisible(s, "t", ["a", "b", "c"], ["a", "b", "c"])).toEqual(["a"]);
  });
});
