import { describe, expect, it } from "vitest";
import { historicoMensal, larguraBarra } from "@/app/(app)/configuracoes/pagamento/historico";

describe("historicoMensal", () => {
  // 1º de dezembro às 01h UTC ainda é 30 de novembro em São Paulo
  const agora = new Date("2026-12-01T01:00:00Z");

  it("12 meses até o atual em São Paulo, do mais antigo ao atual, vazios valendo 0", () => {
    const h = historicoMensal([], agora);
    expect(h).toHaveLength(12);
    expect(h[0]).toEqual({ ano: 2025, mes: 12, n: 0 });
    expect(h[11]).toEqual({ ano: 2026, mes: 11, n: 0 });
  });

  it("soma só os anúncios de cada mês e ignora os meses fora da janela", () => {
    const h = historicoMensal([
      { day: "2026-11-02", level: "ad", n: "3" },
      { day: "2026-11-30", level: "ad", n: 4 },
      { day: "2026-11-30", level: "campaign", n: 9 },
      { day: "2025-12-01", level: "ad", n: 1 },
      { day: "2025-11-30", level: "ad", n: 50 },
    ], agora);
    expect(h[11].n).toBe(7);
    expect(h[0].n).toBe(1);
    expect(h.reduce((s, m) => s + m.n, 0)).toBe(8);
  });

  it("vira o ano na janela", () => {
    const h = historicoMensal([], new Date("2026-03-15T12:00:00Z"));
    expect(h.map((m) => `${m.mes}/${m.ano}`)).toEqual(["4/2025", "5/2025", "6/2025", "7/2025", "8/2025", "9/2025", "10/2025", "11/2025", "12/2025", "1/2026", "2/2026", "3/2026"]);
  });
});

describe("larguraBarra", () => {
  it("proporcional ao maior mês, 2% mínimos com algum anúncio, 0 sem nenhum", () => {
    expect(larguraBarra(50, 100)).toBe(50);
    expect(larguraBarra(1, 1000)).toBe(2);
    expect(larguraBarra(0, 1000)).toBe(0);
    expect(larguraBarra(0, 0)).toBe(0);
  });
});
