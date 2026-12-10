import { describe, expect, it } from "vitest";
import { accentOf, exportRows, formatDuration, inTab, progressSegments, relativeTime, summarizeItems } from "@/lib/fila";
import { falhaTotal, filtrarExport, resumoRows, tabOf, type FiltroExport, type LoteExport } from "@/lib/fila";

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
    expect([0, 19_000, 125_000, 3_600_000, 3_780_000].map(formatDuration)).toEqual(["0s", "19s", "2m 5s", "1h 0m", "1h 3m"]);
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
  it("retomada: maior next_attempt_at futuro dos itens pendentes por limite da Meta", () => {
    const now = Date.parse("2026-11-22T12:00:00Z");
    const item = (status: string, error_kind: string | null, next_attempt_at: string | null) => ({ ad_account_id: "a", level: "ad", status, error_kind, started_at: null, next_attempt_at });
    expect(summarizeItems([item("pending", "temporario", "2026-11-22T12:08:00Z"), item("pending", "limite", "2026-11-22T12:04:00Z")], now).retomaEm).toBe("2026-11-22T12:08:00.000Z");
    expect(summarizeItems([item("pending", "limite", "2026-11-22T11:59:00Z")], now).retomaEm).toBeNull();
    // outras esperas não são da Meta (erro de infraestrutura, vídeo processando) e item já fora da fila não segura o lote
    expect(summarizeItems([item("pending", "infra", "2026-11-22T12:04:00Z"), item("pending", null, "2026-11-22T12:04:00Z"), item("failed", "limite", "2026-11-22T12:04:00Z")], now).retomaEm).toBeNull();
  });
});

const lote = (o: Partial<LoteExport>): LoteExport => ({
  id: "abc12345-0000", name: "Lote", status: "done", total: 3, done: 3, failed: 0, createdAt: "2026-11-10T12:00:00Z", publishedAt: "2026-11-10T12:05:00Z",
  endedAt: "2026-11-10T12:09:00Z", deleted: false, connectionName: "Perfil Um", accounts: "Conta Loja 123", accountIds: ["a"], levels: { ad: { done: 1, total: 1 } }, ...o,
});
const F: FiltroExport = { de: "", ate: "", data: "criacao", perfil: "", conta: "", nome: "", id: "", status: [], resultado: "todos", lixeira: false };

describe("exportar filas", () => {
  it("Falha Total: terminado, com anúncios planejados e nenhum criado", () => {
    expect(falhaTotal("partial", { done: 0, total: 2 })).toBe(true);
    expect(falhaTotal("running", { done: 0, total: 2 })).toBe(false);
    expect(falhaTotal("done", { done: 0, total: 0 })).toBe(false);
  });
  it("filtra por texto, ID, status, resultado, lixeira e período", () => {
    const a = lote({ id: "aaa1", name: "Black Friday" });
    const b = lote({ id: "bbb2", status: "partial", failed: 2, done: 1, levels: { ad: { done: 0, total: 2 } }, deleted: true });
    const c = lote({ id: "ccc3", status: "draft", createdAt: "2026-11-20T12:00:00Z", connectionName: "Outro" });
    const ids = (f: Partial<FiltroExport>) => filtrarExport([a, b, c], { ...F, ...f }).map((j) => j.id);
    expect(ids({})).toEqual(["aaa1", "ccc3"]);
    expect(ids({ lixeira: true })).toEqual(["aaa1", "bbb2", "ccc3"]);
    expect(ids({ nome: "friday", perfil: "perfil um", conta: "loja" })).toEqual(["aaa1"]);
    expect(ids({ id: "CC" })).toEqual(["ccc3"]);
    expect(ids({ status: ["DRAFT"] })).toEqual(["ccc3"]);
    expect(ids({ lixeira: true, status: ["COMPLETED"], resultado: "falha_total" })).toEqual(["bbb2"]);
    expect(ids({ lixeira: true, resultado: "sem_falhas" })).toEqual(["aaa1", "ccc3"]);
    expect(ids({ de: "2026-11-15" })).toEqual(["ccc3"]);
    expect(ids({ ate: "2026-11-10", data: "conclusao" })).toEqual(["aaa1"]); // rascunho não tem conclusão
  });
  it("Modo B: 1 linha por lote", () => {
    const r = resumoRows([lote({})]);
    expect(r).toHaveLength(2);
    expect(r[1].slice(0, 8)).toEqual(["Lote", "abc12345-0000", "COMPLETED", "Perfil Um", 1, 3, 3, 0]);
  });
});
