import { describe, expect, it } from "vitest";
import { artigos, buscar, maisLidos, minutosDeLeitura, trecho } from "@/app/(app)/ajuda/conteudo";

describe("busca da Central de Ajuda", () => {
  it("acha por palavras soltas, sem acento e ignorando palavras curtas", () => {
    expect(buscar("Fila em espera").length).toBeGreaterThan(0);
    expect(buscar("conexao").map((a) => a.slug)).toContain("o-que-e-conexao");
    expect(buscar("de em a")).toEqual([]);
    expect(buscar("zzxqw")).toEqual([]);
  });

  it("põe primeiro quem tem a palavra no título e corta em 10", () => {
    expect(buscar("token expirado")[0].slug).toBe("token-expirado");
    expect(buscar("campanha conta pagina pixel fila").length).toBeLessThanOrEqual(10);
  });

  it("trecho em volta do termo, com reticências", () => {
    const a = artigos.find((x) => x.slug === "repetir-falhas")!;
    const t = trecho(a, "duplicados");
    expect(t).toContain("duplicados");
    expect(t.startsWith("…")).toBe(true);
    expect(trecho(a, "zzxqw")).toBe("");
  });

  it("todo artigo tem resumo, data ISO e pelo menos 1 minuto de leitura; mais lidos existem", () => {
    for (const a of artigos) {
      expect(a.resumo.length).toBeGreaterThan(10);
      expect(a.atualizado).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(minutosDeLeitura(a)).toBeGreaterThanOrEqual(1);
    }
    expect(maisLidos.every(Boolean)).toBe(true);
  });
});
