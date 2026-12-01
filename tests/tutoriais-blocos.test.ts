import { describe, expect, it } from "vitest";
import { blocosDoTexto } from "@/app/(app)/tutoriais/blocos";

describe("blocosDoTexto", () => {
  it("separa subtítulo, parágrafo e listas seguidas", () => {
    expect(blocosDoTexto(["Intro", "## O menu", "- a", "- b", "Fim", "- c"])).toEqual([
      { p: "Intro" }, { h: "O menu" }, { ul: ["a", "b"] }, { p: "Fim" }, { ul: ["c"] },
    ]);
  });
});
