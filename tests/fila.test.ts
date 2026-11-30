import { describe, expect, it } from "vitest";
import { accentOf, exportRows, formatDuration, inTab, progressSegments, relativeTime, summarizeItems } from "@/lib/fila";
import { tabOf } from "@/lib/fila";

describe("fila", () => {
  it("agrupa status em abas", () => {
    expect(tabOf("publishing")).toBe("fila");
    expect(tabOf("partial")).toBe("concluidos");
    expect(inTab("failed", "todos")).toBe(true);
    expect(inTab("failed", "rascunhos")).toBe(false);
  });
  it("exporta com cabeçalho e rótulos em pt-BR", () => {
    const r = exportRows([{ job: "L1", level: "ad", name: "Anúncio 1", account: "Conta", status: "failed", error: null }]);
    expect(r[0]).toEqual(["Lote", "Nível", "Nome", "Conta", "Status", "Erro", "Classe do erro"]);
    expect(r[1]).toEqual(["L1", "Anúncio", "Anúncio 1", "Conta", "Falhou", "", ""]);
  });
  it("lixeira: só ela mostra apagados; as outras os escondem", () => {
    expect(inTab("done", "lixeira", true)).toBe(true);
    expect(inTab("done", "lixeira", false)).toBe(false);
    expect(inTab("done", "todos", true)).toBe(false);
    expect(inTab("done", "concluidos", true)).toBe(false);
  });
  it("CSV traz a classe do erro com o nome da referência", () => {
    const r = exportRows([{ job: "L", level: "ad", name: "A", account: "C", status: "failed", error: "x", errorKind: "limite" }]);
    expect(r[1][6]).toBe("Rate Limited");
  });
  it("duração e tempo relativo em pt-BR", () => {
    expect([0, 19_000, 125_000, 3_600_000, 3_780_000].map(formatDuration)).toEqual(["0s", "19s", "2min 5s", "1h", "1h 3min"]);
    const now = Date.parse("2026-11-22T12:00:00Z");
    expect(["2026-11-22T11:59:40Z", "2026-11-22T11:55:00Z", "2026-11-22T10:00:00Z", "2026-11-20T12:00:00Z", "2026-11-21T11:00:00Z"].map((d) => relativeTime(d, now)))
      .toEqual(["há menos de um minuto", "há 5 minutos", "há cerca de 2 horas", "há 2 dias", "há 1 dia"]);
  });
  it("segmentos da barra de progresso", () => {
    expect(progressSegments(0, 0, 0)).toEqual({ donePct: 0, failPct: 0, pct: 0 });
    expect(progressSegments(6, 2, 10)).toEqual({ donePct: 60, failPct: 20, pct: 80 });
    expect(progressSegments(11, 0, 10).pct).toBe(100);
  });
  it("resume itens: níveis, contas, classes e duração", () => {
    const s = summarizeItems([
      { ad_account_id: "a", level: "campaign", status: "done", error_kind: null, started_at: "2026-11-22T12:00:00Z" },
      { ad_account_id: "b", level: "ad", status: "failed", error_kind: "limite", started_at: "2026-11-22T12:00:20Z" },
      { ad_account_id: "b", level: "adset", status: "pending", error_kind: null, started_at: null },
    ]);
    expect(s.levels).toEqual({ campaign: { done: 1, total: 1 }, adset: { done: 0, total: 1 }, ad: { done: 0, total: 1 } });
    expect(s.accountIds).toEqual(["a", "b"]);
    expect(s.kinds).toEqual(["limite"]);
    expect(s.durationMs).toBe(20_000);
    expect(summarizeItems([]).durationMs).toBeNull();
    expect(summarizeItems([{ ad_account_id: "a", level: "ad", status: "failed", error_kind: "invalido", started_at: null }]).kinds).toEqual(["outro"]);
    expect(accentOf("partial")).toBe("border-l-amber-500");
  });
});
