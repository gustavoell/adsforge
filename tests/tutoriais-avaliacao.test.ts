import { describe, expect, it } from "vitest";
import { agregarNotas, notaTexto, proximaEstrela, resumoNota } from "@/app/(app)/tutoriais/avaliacoes";

describe("resumoNota", () => {
  it("média com uma casa e vírgula, singular e plural", () => {
    expect(resumoNota(5, 2)).toBe("5,0 · 2 avaliações");
    expect(resumoNota(4, 1)).toBe("4,0 · 1 avaliação");
    expect(resumoNota(11 / 3, 3)).toBe("3,7 · 3 avaliações");
  });
  it("sem avaliações convida a avaliar", () => {
    expect(resumoNota(0, 0)).toBe("Seja o primeiro a avaliar");
  });
  it("notaTexto", () => expect(notaTexto(4.25)).toBe("4,3"));
});

describe("agregarNotas", () => {
  it("média e contagem por vídeo", () => {
    expect(agregarNotas([{ slug: "a", stars: 5 }, { slug: "a", stars: 4 }, { slug: "b", stars: 1 }])).toEqual({
      a: { media: 4.5, total: 2 },
      b: { media: 1, total: 1 },
    });
    expect(agregarNotas([])).toEqual({});
  });
});

describe("proximaEstrela", () => {
  it("setas andam e ficam presas em 1..5", () => {
    expect(proximaEstrela(3, "ArrowRight")).toBe(4);
    expect(proximaEstrela(3, "ArrowUp")).toBe(4);
    expect(proximaEstrela(5, "ArrowRight")).toBe(5);
    expect(proximaEstrela(3, "ArrowLeft")).toBe(2);
    expect(proximaEstrela(1, "ArrowDown")).toBe(1);
    expect(proximaEstrela(0, "ArrowRight")).toBe(1);
    expect(proximaEstrela(0, "ArrowLeft")).toBe(1);
  });
  it("Home e End; outras teclas não mexem", () => {
    expect(proximaEstrela(3, "Home")).toBe(1);
    expect(proximaEstrela(2, "End")).toBe(5);
    expect(proximaEstrela(2, "Enter")).toBeNull();
  });
});
