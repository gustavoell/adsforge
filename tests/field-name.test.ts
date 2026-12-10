import { describe, expect, it } from "vitest";
import { dropClosingBrace, suggest, AD_VARS } from "@/app/(app)/criar-campanha/steps/ui";

const labels = (q: string) => suggest(AD_VARS, q).map((v) => v[1]);

describe("the {{ list in the Ad Name field", () => {
  it("shows at most 8, in the reference order", () => {
    expect(labels("")).toEqual(["Conta (Nome)", "Conta (Apelido)", "Conta (ID)", "Criativos", "Orçamento", "Estrutura", "Sequencial", "Sequencial global"]);
    // the reference also shows Catalog and Product Set, which AdsForge does not have
    expect(labels("p")).toEqual(["Conta (Apelido)", "Sequencial global", "Pixel", "Objetivo", "Página", "ID da Fila", "País", "Países"]);
  });
  it("searches ignoring accents and finds Criativos and Criativo separately", () => {
    expect(suggest(AD_VARS, "CRI").map((v) => v[0])).toEqual(["{criativos}", "{criativo}"]);
    expect(labels("pagina")).toEqual(["Página"]);
  });
});

describe("Backspace right after a pill", () => {
  it("turns the variable back into text without the closing }", () => {
    expect(dropClosingBrace("Teste {conta}", 13)).toBe("Teste {conta");
    expect(dropClosingBrace("a{data:DD/MM}b", 13)).toBe("a{data:DD/MMb");
  });
  it("otherwise it is a regular Backspace", () => {
    expect(dropClosingBrace("Teste {conta} x", 15)).toBeNull();
    expect(dropClosingBrace("Teste", 5)).toBeNull();
  });
});
