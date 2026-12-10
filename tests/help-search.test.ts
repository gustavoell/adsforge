import { describe, expect, it } from "vitest";
import { articles, searchArticles, mostRead, readingMinutes, excerpt } from "@/app/(app)/ajuda/content";

describe("Help Center search", () => {
  it("finds by loose words, without accents and ignoring short words", () => {
    expect(searchArticles("Fila em espera").length).toBeGreaterThan(0);
    expect(searchArticles("conexao").map((a) => a.slug)).toContain("o-que-e-conexao");
    expect(searchArticles("de em a")).toEqual([]);
    expect(searchArticles("zzxqw")).toEqual([]);
  });

  it("ranks first the ones with the word in the title and caps at 10", () => {
    expect(searchArticles("token expirado")[0].slug).toBe("token-expirado");
    expect(searchArticles("campanha conta pagina pixel fila").length).toBeLessThanOrEqual(10);
  });

  it("excerpt around the term, with ellipsis", () => {
    const a = articles.find((x) => x.slug === "repetir-falhas")!;
    const t = excerpt(a, "duplicados");
    expect(t).toContain("duplicados");
    expect(t.startsWith("…")).toBe(true);
    expect(excerpt(a, "zzxqw")).toBe("");
  });

  it("every article has a summary, an ISO date and at least 1 reading minute; most read exist", () => {
    for (const a of articles) {
      expect(a.summary.length).toBeGreaterThan(10);
      expect(a.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(readingMinutes(a)).toBeGreaterThanOrEqual(1);
    }
    expect(mostRead.every(Boolean)).toBe(true);
  });
});
