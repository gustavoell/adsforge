import { describe, expect, it } from "vitest";
import {
  contaDeInsights, contarProducao, disponiveis, disposicao, diasEntre, formatar, intervalo, linhasCsv, nomePadrao, parametrosSchema, primeiroErro,
  rotuloPeriodo, semanaIso, statusEfetivo, totaisPorMoeda, valor, type ContaRel,
} from "@/lib/relatorios";

// meio-dia em São Paulo (UTC-3)
const sp = (iso: string, hora = "12:00") => new Date(`${iso}T${hora}:00-03:00`);
const U1 = "10000000-0000-4000-8000-000000000001";

describe("intervalo", () => {
  it("mensal: dia 1 até hoje, no dia de São Paulo (01/12 00:30 SP ainda é 03:30 UTC do mesmo dia; 30/11 23:30 SP já é 01/12 UTC)", () => {
    expect(intervalo("mensal", sp("2026-12-01", "00:30"))).toEqual({ desde: "2026-12-01", ate: "2026-12-01" });
    expect(intervalo("mensal", sp("2026-11-30", "23:30"))).toEqual({ desde: "2026-11-01", ate: "2026-11-30" });
    expect(intervalo("mensal", sp("2027-01-01"))).toEqual({ desde: "2027-01-01", ate: "2027-01-01" });
  });
  it("semanal: segunda a domingo da última semana completa (domingo e segunda)", () => {
    expect(intervalo("semanal", sp("2026-12-01"))).toEqual({ desde: "2026-11-23", ate: "2026-11-29" }); // terça
    expect(intervalo("semanal", sp("2026-11-29"))).toEqual({ desde: "2026-11-16", ate: "2026-11-22" }); // domingo: a semana ainda não fechou
    expect(intervalo("semanal", sp("2026-11-30"))).toEqual({ desde: "2026-11-23", ate: "2026-11-29" }); // segunda
    expect(intervalo("semanal", sp("2027-01-04"))).toEqual({ desde: "2026-12-28", ate: "2027-01-03" }); // cruza o ano
  });
});

describe("semana ISO e nomes", () => {
  it("semanas da virada do ano", () => {
    expect(semanaIso("2026-11-23")).toBe(48);
    expect(semanaIso("2026-12-28")).toBe(53); // 2026 tem 53 semanas
    expect(semanaIso("2027-01-03")).toBe(53);
    expect(semanaIso("2027-01-04")).toBe(1);
    expect(semanaIso("2024-12-30")).toBe(1); // segunda de 2024 que já é semana 1 de 2025
    expect(semanaIso("2021-01-03")).toBe(53);
  });
  it("nome padrão e período", () => {
    expect(nomePadrao("mensal", "2026-12-01", "2026-12-01")).toBe("Relatório Mensal - Dezembro 2026");
    expect(nomePadrao("mensal", "2027-03-01", "2027-03-09")).toBe("Relatório Mensal - Março 2027");
    expect(nomePadrao("semanal", "2026-11-23", "2026-11-29")).toBe("Relatório Semanal - Semana 48");
    expect(nomePadrao("personalizado", "2026-11-01", "2026-11-15")).toBe("Relatório Personalizado - 01/11 a 15/11");
    expect(rotuloPeriodo("2026-11-01", "2026-11-30")).toBe("01/11 - 30/11");
    expect(diasEntre("2026-11-01", "2026-11-30")).toBe(30);
  });
  it("plural", () => {
    expect(disponiveis(0)).toBe("0 relatórios disponíveis");
    expect(disponiveis(1)).toBe("1 relatório disponível");
    expect(disponiveis(4)).toBe("4 relatórios disponíveis");
  });
});

describe("parametrosSchema", () => {
  const agora = sp("2026-12-01");
  const ok = (v: unknown) => parametrosSchema(agora).safeParse(v);
  const erro = (v: unknown) => { const r = ok(v); return r.success ? null : primeiroErro(r.error); };

  it("mensal/semanal ignoram datas e métricas do navegador", () => {
    const r = ok({ tipo: "semanal", desde: "2020-01-01", ate: "2020-01-02", contas: [U1, U1], metricas: ["gasto"] });
    expect(r.success && r.data).toMatchObject({ desde: "2026-11-23", ate: "2026-11-29", contas: [U1], nome: "Relatório Semanal - Semana 48" });
    expect(r.success && r.data.metricas).toHaveLength(12);
  });
  it("personalizado: 92 dias passa, 93 não; futuro e ordem invertida não", () => {
    const base = { tipo: "personalizado", contas: [U1], metricas: ["gasto", "ctr"] };
    const r = ok({ ...base, desde: "2026-08-31", ate: "2026-11-30", nome: "  Meu  " });
    expect(r.success && r.data).toMatchObject({ metricas: ["gasto", "ctr"], nome: "Meu" });
    expect(erro({ ...base, desde: "2026-08-30", ate: "2026-11-30" })).toBe("O período pode ter no máximo 92 dias.");
    expect(erro({ ...base, desde: "2026-12-01", ate: "2026-12-02" })).toBe("A data Até não pode ser no futuro.");
    expect(erro({ ...base, desde: "2026-11-10", ate: "2026-11-01" })).toBe("A data De precisa ser antes da data Até.");
    expect(erro({ ...base, desde: "", ate: "" })).toBe("Data inicial inválida.");
    expect(erro({ ...base, desde: "2026-11-01", ate: "2026-11-02", nome: "x".repeat(121) })).toBe("Nome com mais de 120 caracteres.");
  });
  it("contas e métricas", () => {
    const p = { tipo: "personalizado", desde: "2026-11-01", ate: "2026-11-02" };
    const muitas = Array.from({ length: 16 }, (_, i) => `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(erro({ ...p, contas: muitas, metricas: ["gasto"] })).toBe("Escolha até 15 contas.");
    expect(erro({ ...p, contas: [], metricas: ["gasto"] })).toBe("Escolha ao menos uma conta.");
    expect(erro({ ...p, contas: ["x"], metricas: ["gasto"] })).toBe("Conta inválida.");
    expect(erro({ ...p, contas: [U1], metricas: ["roas"] })).toBe("Métrica inválida.");
    expect(erro({ ...p, contas: [U1], metricas: [] })).toBe("Escolha ao menos uma métrica.");
    expect(erro({ ...p, tipo: "campanha", contas: [U1] })).toBe("Tipo de relatório inválido.");
  });
});

describe("dados", () => {
  const conta = (id: string, moeda: string, gasto: number, resultados: number | null): ContaRel =>
    ({ id, nome: `Conta ${id}`, moeda, gasto, impressoes: 1000, alcance: 500, cliques: 10, resultados, campanhas: 1, anuncios: 3, falhas: 1 });

  it("conta: totais da Meta + produção; resultado pela regra de agregar", () => {
    const c = contaDeInsights({ id: "a", nome: "A", moeda: "BRL" }, { spend: "12.5", impressions: "100", clicks: "4", reach: "80", actions: [{ action_type: "lead", value: "2" }] }, { campanhas: 1, anuncios: 2, falhas: 0 });
    expect(c).toEqual({ id: "a", nome: "A", moeda: "BRL", gasto: 12.5, impressoes: 100, alcance: 80, cliques: 4, resultados: 2, campanhas: 1, anuncios: 2, falhas: 0 });
    expect(contaDeInsights({ id: "b", nome: "B", moeda: "USD" }, undefined, { campanhas: 0, anuncios: 0, falhas: 0 })).toMatchObject({ gasto: 0, resultados: null });
  });
  it("produção: conta por nível/status e lotes distintos", () => {
    const r = contarProducao([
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
  it("métricas derivadas e formato", () => {
    const [g] = totaisPorMoeda([conta("a", "BRL", 10, null), conta("b", "BRL", 30, 4)]);
    expect(g).toMatchObject({ moeda: "BRL", contas: 2, totais: { gasto: 40, impressoes: 2000, resultados: 4, anuncios: 6 } });
    expect(valor("cpm", g.totais)).toBe(20);
    expect(valor("ctr", g.totais)).toBe(1);
    expect(valor("custo_resultado", g.totais)).toBe(10);
    expect(valor("cpc", { ...g.totais, cliques: 0 })).toBeNull();
    expect(formatar("ctr", 1, "BRL")).toBe("1,00%");
    expect(formatar("resultados", null, "BRL")).toBe("—");
    expect(formatar("gasto", 40, "BRL").replace(/\s/g, " ")).toBe("R$ 40,00");
  });
  it("CSV: uma linha por conta e um total por moeda, sem misturar", () => {
    const linhas = linhasCsv({ contas: [conta("a", "USD", 5, null), conta("b", "BRL", 10.5, 2), conta("c", "BRL", 1, null)], lotes: 1, producao: { campanhas: 3, anuncios: 9, falhas: 3 } }, ["resultados", "gasto"]);
    expect(linhas).toEqual([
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
  it("CSV: sem dados da Meta ainda traz a produção do AdsForge (Lotes + métricas marcadas, na ordem da tela)", () => {
    const linhas = linhasCsv({ contas: [], lotes: 2, producao: { campanhas: 2, anuncios: 2, falhas: 0 } }, ["anuncios", "gasto", "campanhas"]);
    expect(linhas).toEqual([
      ["Conta", "Moeda", "Gasto", "Campanhas criadas", "Anúncios criados"],
      [],
      ["No AdsForge"],
      ["Lotes", 2],
      ["Campanhas criadas", 2],
      ["Anúncios criados", 2],
    ]);
  });
  it("Content-Disposition só com ASCII no filename e UTF-8 no filename*", () => {
    expect(disposicao('Relatório "Mensal" / Nov')).toBe(`attachment; filename="Relatorio Mensal Nov.csv"; filename*=UTF-8''${encodeURIComponent("Relatório Mensal Nov.csv")}`);
  });
});

describe("statusEfetivo", () => {
  it("processando parado há mais de 10 min vira erro", () => {
    const agora = new Date("2026-12-01T12:00:00Z");
    expect(statusEfetivo("processando", "2026-12-01T11:55:00Z", agora)).toBe("processando");
    expect(statusEfetivo("processando", "2026-12-01T11:49:00Z", agora)).toBe("erro");
    expect(statusEfetivo("pronto", "2026-01-01T00:00:00Z", agora)).toBe("pronto");
  });
});

describe("query da prévia", () => {
  it("ida e volta pela URL", async () => {
    const { paraQuery, deQuery } = await import("@/lib/relatorios");
    const schema = parametrosSchema(sp("2026-12-01"));
    const p = schema.parse({ tipo: "personalizado", desde: "2026-11-01", ate: "2026-11-15", contas: [U1], metricas: ["cpm", "gasto"], nome: "A, B & C" });
    expect(schema.parse(deQuery(Object.fromEntries(new URLSearchParams(paraQuery(p)))))).toEqual(p);
  });
});
