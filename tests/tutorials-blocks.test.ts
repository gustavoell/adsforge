import { describe, expect, it } from "vitest";
import { blocksFromText } from "@/app/(app)/tutoriais/blocks";

describe("blocksFromText", () => {
  it("splits subheading, paragraph and consecutive lists", () => {
    expect(blocksFromText(["Intro", "## O menu", "- a", "- b", "Fim", "- c"])).toEqual([
      { p: "Intro" }, { h: "O menu" }, { ul: ["a", "b"] }, { p: "Fim" }, { ul: ["c"] },
    ]);
  });
});
