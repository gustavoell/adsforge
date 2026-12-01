import { describe, expect, it } from "vitest";
import { NOVIDADES, dataNovidade } from "@/components/novidades";

describe("NOVIDADES", () => {
  it("versões no formato x.y.z, sem repetir, da mais nova para a mais antiga", () => {
    const versoes = NOVIDADES.map((v) => v.versao);
    expect(new Set(versoes).size).toBe(versoes.length);
    for (const v of versoes) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    const datas = NOVIDADES.map((v) => Date.parse(v.data));
    for (const d of datas) expect(Number.isNaN(d)).toBe(false);
    for (let i = 1; i < datas.length; i++) expect(datas[i]).toBeLessThan(datas[i - 1]);
  });

  it("cada versão tem de 1 a 3 destaques, todos novos, e grupos não vazios", () => {
    for (const v of NOVIDADES) {
      expect(v.destaques.length).toBeGreaterThanOrEqual(1);
      expect(v.destaques.length).toBeLessThanOrEqual(3);
      for (const d of v.destaques) expect(d.tipo).toBe("novo");
      for (const g of v.grupos) expect(g.itens.length).toBeGreaterThan(0);
    }
  });

  it("nenhum texto cita a outra ferramenta nem recursos indisponíveis", () => {
    const textos = NOVIDADES.flatMap((v) => [...v.destaques, ...v.grupos.flatMap((g) => [{ titulo: g.area, texto: "" }, ...g.itens])]).flatMap((i) => [i.titulo, i.texto]).join(" ");
    expect(textos).not.toMatch(/directads|refer[eê]ncia|proxy/i);
  });

  it("data no formato longo do Brasil, no fuso de São Paulo", () => {
    expect(dataNovidade("2026-12-01T14:01:50-03:00")).toBe("1 de dezembro de 2026 às 14:01");
  });
});
