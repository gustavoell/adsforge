import { describe, expect, it } from "vitest";
import {
  accountFromInsights, countProduction, availableLabel, contentDisposition, daysBetween, formatMetric, periodRange, csvRows, defaultName, paramsSchema, firstError,
  periodLabel, isoWeek, effectiveStatus, totalsByCurrency, metricValue, type ReportAccount,
} from "@/lib/reports";

// noon in São Paulo (UTC-3)
const sp = (iso: string, time = "12:00") => new Date(`${iso}T${time}:00-03:00`);
const U1 = "10000000-0000-4000-8000-000000000001";

describe("periodRange", () => {
  it("monthly: day 1 through today, in the São Paulo day (12/01 00:30 SP is still 03:30 UTC on the same day; 11/30 23:30 SP is already 12/01 UTC)", () => {
    expect(periodRange("mensal", sp("2026-12-01", "00:30"))).toEqual({ desde: "2026-12-01", ate: "2026-12-01" });
    expect(periodRange("mensal", sp("2026-11-30", "23:30"))).toEqual({ desde: "2026-11-01", ate: "2026-11-30" });
    expect(periodRange("mensal", sp("2027-01-01"))).toEqual({ desde: "2027-01-01", ate: "2027-01-01" });
  });
  it("weekly: Monday to Sunday of the last full week (on Sunday and on Monday)", () => {
    expect(periodRange("semanal", sp("2026-12-01"))).toEqual({ desde: "2026-11-23", ate: "2026-11-29" }); // Tuesday
    expect(periodRange("semanal", sp("2026-11-29"))).toEqual({ desde: "2026-11-16", ate: "2026-11-22" }); // Sunday: the week has not closed yet
    expect(periodRange("semanal", sp("2026-11-30"))).toEqual({ desde: "2026-11-23", ate: "2026-11-29" }); // Monday
    expect(periodRange("semanal", sp("2027-01-04"))).toEqual({ desde: "2026-12-28", ate: "2027-01-03" }); // crosses the year
  });
});

describe("ISO week and names", () => {
  it("weeks around the turn of the year", () => {
    expect(isoWeek("2026-11-23")).toBe(48);
    expect(isoWeek("2026-12-28")).toBe(53); // 2026 has 53 weeks
    expect(isoWeek("2027-01-03")).toBe(53);
    expect(isoWeek("2027-01-04")).toBe(1);
    expect(isoWeek("2024-12-30")).toBe(1); // a Monday of 2024 that is already week 1 of 2025
    expect(isoWeek("2021-01-03")).toBe(53);
  });
  it("default name and period label", () => {
    expect(defaultName("mensal", "2026-12-01", "2026-12-01")).toBe("Relatório Mensal - Dezembro 2026");
    expect(defaultName("mensal", "2027-03-01", "2027-03-09")).toBe("Relatório Mensal - Março 2027");
    expect(defaultName("semanal", "2026-11-23", "2026-11-29")).toBe("Relatório Semanal - Semana 48");
    expect(defaultName("personalizado", "2026-11-01", "2026-11-15")).toBe("Relatório Personalizado - 01/11 a 15/11");
    expect(periodLabel("2026-11-01", "2026-11-30")).toBe("01/11 - 30/11");
    expect(daysBetween("2026-11-01", "2026-11-30")).toBe(30);
  });
  it("plural", () => {
    expect(availableLabel(0)).toBe("0 relatórios disponíveis");
    expect(availableLabel(1)).toBe("1 relatório disponível");
    expect(availableLabel(4)).toBe("4 relatórios disponíveis");
  });
});

describe("paramsSchema", () => {
  const now = sp("2026-12-01");
  const ok = (v: unknown) => paramsSchema(now).safeParse(v);
  const err = (v: unknown) => { const r = ok(v); return r.success ? null : firstError(r.error); };

  it("monthly/weekly ignore dates and metrics sent by the browser", () => {
    const r = ok({ tipo: "semanal", desde: "2020-01-01", ate: "2020-01-02", contas: [U1, U1], metricas: ["gasto"] });
    expect(r.success && r.data).toMatchObject({ desde: "2026-11-23", ate: "2026-11-29", contas: [U1], nome: "Relatório Semanal - Semana 48" });
    expect(r.success && r.data.metricas).toHaveLength(12);
  });
  it("custom: 92 days passes, 93 does not; future and reversed order do not", () => {
    const base = { tipo: "personalizado", contas: [U1], metricas: ["gasto", "ctr"] };
    const r = ok({ ...base, desde: "2026-08-31", ate: "2026-11-30", nome: "  Meu  " });
    expect(r.success && r.data).toMatchObject({ metricas: ["gasto", "ctr"], nome: "Meu" });
    expect(err({ ...base, desde: "2026-08-30", ate: "2026-11-30" })).toBe("O período pode ter no máximo 92 dias.");
    expect(err({ ...base, desde: "2026-12-01", ate: "2026-12-02" })).toBe("A data Até não pode ser no futuro.");
    expect(err({ ...base, desde: "2026-11-10", ate: "2026-11-01" })).toBe("A data De precisa ser antes da data Até.");
    expect(err({ ...base, desde: "", ate: "" })).toBe("Data inicial inválida.");
    expect(err({ ...base, desde: "2026-11-01", ate: "2026-11-02", nome: "x".repeat(121) })).toBe("Nome com mais de 120 caracteres.");
  });
  it("accounts and metrics", () => {
    const p = { tipo: "personalizado", desde: "2026-11-01", ate: "2026-11-02" };
    const tooMany = Array.from({ length: 16 }, (_, i) => `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(err({ ...p, contas: tooMany, metricas: ["gasto"] })).toBe("Escolha até 15 contas.");
    expect(err({ ...p, contas: [], metricas: ["gasto"] })).toBe("Escolha ao menos uma conta.");
    expect(err({ ...p, contas: ["x"], metricas: ["gasto"] })).toBe("Conta inválida.");
    expect(err({ ...p, contas: [U1], metricas: ["roas"] })).toBe("Métrica inválida.");
    expect(err({ ...p, contas: [U1], metricas: [] })).toBe("Escolha ao menos uma métrica.");
    expect(err({ ...p, tipo: "campanha", contas: [U1] })).toBe("Tipo de relatório inválido.");
  });
});

describe("data", () => {
  const account = (id: string, moeda: string, gasto: number, resultados: number | null): ReportAccount =>
    ({ id, nome: `Conta ${id}`, moeda, gasto, impressoes: 1000, alcance: 500, cliques: 10, resultados, campanhas: 1, anuncios: 3, falhas: 1 });

  it("account: Meta totals + production; results follow the aggregation rule", () => {
    const c = accountFromInsights({ id: "a", nome: "A", moeda: "BRL" }, { spend: "12.5", impressions: "100", clicks: "4", reach: "80", actions: [{ action_type: "lead", value: "2" }] }, { campanhas: 1, anuncios: 2, falhas: 0 });
    expect(c).toEqual({ id: "a", nome: "A", moeda: "BRL", gasto: 12.5, impressoes: 100, alcance: 80, cliques: 4, resultados: 2, campanhas: 1, anuncios: 2, falhas: 0 });
    expect(accountFromInsights({ id: "b", nome: "B", moeda: "USD" }, undefined, { campanhas: 0, anuncios: 0, falhas: 0 })).toMatchObject({ gasto: 0, resultados: null });
  });
  it("production: counts by level/status and distinct jobs", () => {
    const r = countProduction([
      { job_id: "j1", ad_account_id: "a", level: "campaign", status: "done" },
      { job_id: "j1", ad_account_id: "a", level: "ad", status: "done" },
      { job_id: "j1", ad_account_id: "a", level: "ad", status: "failed" },
      { job_id: "j2", ad_account_id: "b", level: "adset", status: "done" },
    ]);
    expect(r.lotes).toBe(2);
    expect(r.producao).toEqual({ campanhas: 1, anuncios: 1, falhas: 1 });
    expect(r.porConta.get("a")).toEqual({ campanhas: 1, anuncios: 1, falhas: 1 });
    expect(r.porConta.get("b")).toEqual({ campanhas: 0, anuncios: 0, falhas: 0 });
  });
  it("derived metrics and formatting", () => {
    const [g] = totalsByCurrency([account("a", "BRL", 10, null), account("b", "BRL", 30, 4)]);
    expect(g).toMatchObject({ currency: "BRL", contas: 2, totals: { gasto: 40, impressoes: 2000, resultados: 4, anuncios: 6 } });
    expect(metricValue("cpm", g.totals)).toBe(20);
    expect(metricValue("ctr", g.totals)).toBe(1);
    expect(metricValue("custo_resultado", g.totals)).toBe(10);
    expect(metricValue("cpc", { ...g.totals, cliques: 0 })).toBeNull();
    expect(formatMetric("ctr", 1, "BRL")).toBe("1,00%");
    expect(formatMetric("resultados", null, "BRL")).toBe("—");
    expect(formatMetric("gasto", 40, "BRL").replace(/\s/g, " ")).toBe("R$ 40,00");
  });
  it("CSV: one row per account and one total per currency, never mixed", () => {
    const rows = csvRows({ contas: [account("a", "USD", 5, null), account("b", "BRL", 10.5, 2), account("c", "BRL", 1, null)], lotes: 1, producao: { campanhas: 3, anuncios: 9, falhas: 3 } }, ["resultados", "gasto"]);
    expect(rows).toEqual([
      ["Conta", "Moeda", "Gasto", "Resultados"],
      ["Conta a", "USD", "5,00", ""],
      ["Conta b", "BRL", "10,50", 2],
      ["Conta c", "BRL", "1,00", ""],
      ["Total BRL", "BRL", "11,50", 2],
      ["Total USD", "USD", "5,00", ""],
      [],
      ["No AdsForge"],
      ["Lotes", 1],
    ]);
  });
  it("CSV: without Meta data still includes AdsForge production (jobs + selected metrics, in screen order)", () => {
    const rows = csvRows({ contas: [], lotes: 2, producao: { campanhas: 2, anuncios: 2, falhas: 0 } }, ["anuncios", "gasto", "campanhas"]);
    expect(rows).toEqual([
      ["Conta", "Moeda", "Gasto", "Campanhas criadas", "Anúncios criados"],
      [],
      ["No AdsForge"],
      ["Lotes", 2],
      ["Campanhas criadas", 2],
      ["Anúncios criados", 2],
    ]);
  });
  it("Content-Disposition with ASCII only in filename and UTF-8 in filename*", () => {
    expect(contentDisposition('Relatório "Mensal" / Nov')).toBe(`attachment; filename="Relatorio Mensal Nov.csv"; filename*=UTF-8''${encodeURIComponent("Relatório Mensal Nov.csv")}`);
  });
});

describe("effectiveStatus", () => {
  it("processing stuck for more than 10 min becomes an error", () => {
    const now = new Date("2026-12-01T12:00:00Z");
    expect(effectiveStatus("processando", "2026-12-01T11:55:00Z", now)).toBe("processando");
    expect(effectiveStatus("processando", "2026-12-01T11:49:00Z", now)).toBe("erro");
    expect(effectiveStatus("pronto", "2026-01-01T00:00:00Z", now)).toBe("pronto");
  });
});

describe("preview query", () => {
  it("round-trips through the URL", async () => {
    const { toQuery, fromQuery } = await import("@/lib/reports");
    const schema = paramsSchema(sp("2026-12-01"));
    const p = schema.parse({ tipo: "personalizado", desde: "2026-11-01", ate: "2026-11-15", contas: [U1], metricas: ["cpm", "gasto"], nome: "A, B & C" });
    expect(schema.parse(fromQuery(Object.fromEntries(new URLSearchParams(toQuery(p)))))).toEqual(p);
  });
});
