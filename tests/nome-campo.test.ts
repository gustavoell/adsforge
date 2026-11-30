import { describe, expect, it } from "vitest";
import { semFecho, sugerir, VARS_ANUNCIO } from "@/app/(app)/criar-campanha/steps/ui";

const rotulos = (q: string) => sugerir(VARS_ANUNCIO, q).map((v) => v[1]);

describe("lista do {{ do Nome do Anúncio", () => {
  it("mostra no máximo 8, na ordem da referência", () => {
    expect(rotulos("")).toEqual(["Conta (Nome)", "Conta (Apelido)", "Conta (ID)", "Criativos", "Orçamento", "Estrutura", "Sequencial", "Sequencial global"]);
    // a referência mostra ainda Catálogo e Conjunto de Produtos, que o AdsForge não tem
    expect(rotulos("p")).toEqual(["Conta (Apelido)", "Sequencial global", "Pixel", "Objetivo", "Página", "ID da Fila", "País", "Países"]);
  });
  it("busca sem acento e acha Criativos e Criativo separados", () => {
    expect(sugerir(VARS_ANUNCIO, "CRI").map((v) => v[0])).toEqual(["{criativos}", "{criativo}"]);
    expect(rotulos("pagina")).toEqual(["Página"]);
  });
});

describe("Backspace logo depois de uma pílula", () => {
  it("devolve a variável em texto sem o } final", () => {
    expect(semFecho("Teste {conta}", 13)).toBe("Teste {conta");
    expect(semFecho("a{data:DD/MM}b", 13)).toBe("a{data:DD/MMb");
  });
  it("fora disso é o Backspace comum", () => {
    expect(semFecho("Teste {conta} x", 15)).toBeNull();
    expect(semFecho("Teste", 5)).toBeNull();
  });
});
