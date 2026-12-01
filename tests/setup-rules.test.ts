import { describe, expect, it } from "vitest";
import { buildSetupChecklist, cleanupStatuses, resumoSetup, selectCleanup, volumeCap, type CleanupCampaign } from "@/lib/meta/setup-rules";

const base = { account_status: 1, funding_source_details: { display_string: "Visa *1234" }, currency: "BRL", timezone_name: "America/Sao_Paulo", spend_cap: "0", amount_spent: "500", pixels: 1, pages: 2 };
const state = (d: Parameters<typeof buildSetupChecklist>[0], id: string) => buildSetupChecklist(d).find((i) => i.id === id)?.state;

describe("buildSetupChecklist", () => {
  it("conta completa: tudo ok", () => {
    expect(buildSetupChecklist(base).every((i) => i.state === "ok")).toBe(true);
  });
  it("status desativada mostra o motivo", () => {
    const s = buildSetupChecklist({ ...base, account_status: 2, disable_reason: 3 }).find((i) => i.id === "status")!;
    expect(s.state).toBe("erro");
    expect(s.detail).toContain("risco de pagamento");
  });
  it("sem pagamento, sem página: erro", () => {
    expect(state({ ...base, funding_source_details: null }, "pagamento")).toBe("erro");
    expect(state({ ...base, pages: 0 }, "pagina")).toBe("erro");
  });
  it("limite de gasto: aviso acima de 90%, erro em 100%", () => {
    expect(state({ ...base, spend_cap: "1000", amount_spent: "900" }, "limite")).toBe("ok");
    expect(state({ ...base, spend_cap: "1000", amount_spent: "950" }, "limite")).toBe("aviso");
    expect(state({ ...base, spend_cap: "1000", amount_spent: "1000" }, "limite")).toBe("erro");
  });
  it("pixel: nenhum ou ilegível vira aviso", () => {
    expect(state({ ...base, pixels: 0 }, "pixel")).toBe("aviso");
    expect(state({ ...base, pixels: null }, "pixel")).toBe("aviso");
  });
});

describe("selectCleanup", () => {
  const now = Date.parse("2026-11-22T00:00:00Z");
  const c = (id: string, s: string, dias: number): CleanupCampaign => ({ id, name: id, effective_status: s, created_time: new Date(now - dias * 86_400_000).toISOString() });
  const list = [c("a", "ACTIVE", 100), c("p", "PAUSED", 100), c("w", "WITH_ISSUES", 100), c("r", "ARCHIVED", 100), c("i", "IN_PROCESS", 100), c("novo", "PAUSED", 2)];
  const ids = (o: Parameters<typeof selectCleanup>[1]) => selectCleanup(list, { now, ...o }).map((x) => x.id);

  it("nunca inclui ACTIVE, em nenhum filtro", () => {
    for (const filtro of ["pausadas", "sem_entrega", "exceto_ativas"] as const)
      for (const acao of ["ARCHIVED", "DELETED"] as const) {
        expect(ids({ filtro, acao })).not.toContain("a");
        expect(cleanupStatuses(filtro, acao)).not.toContain("ACTIVE");
      }
  });
  it("filtros por status", () => {
    expect(ids({ filtro: "pausadas", acao: "ARCHIVED" })).toEqual(["p", "novo"]);
    expect(ids({ filtro: "sem_entrega", acao: "ARCHIVED" })).toEqual(["p", "w", "novo"]);
    expect(ids({ filtro: "exceto_ativas", acao: "ARCHIVED" })).toEqual(["p", "w", "novo"]); // arquivar o arquivado não faz sentido; em processamento fica de fora
    expect(ids({ filtro: "exceto_ativas", acao: "DELETED" })).toEqual(["p", "w", "r", "novo"]);
  });
  it("idade mínima em dias; sem data não entra", () => {
    expect(ids({ filtro: "pausadas", acao: "ARCHIVED", dias: 30 })).toEqual(["p"]);
    expect(selectCleanup([{ id: "x", name: "x", effective_status: "PAUSED" }], { filtro: "pausadas", acao: "ARCHIVED", dias: 1, now })).toEqual([]);
  });
});

describe("resumoSetup", () => {
  it("tudo ok, erro e aviso", () => {
    expect(resumoSetup(buildSetupChecklist(base))).toBe("ok");
    expect(resumoSetup(buildSetupChecklist({ ...base, pages: 0 }))).toBe("atencao");
    expect(resumoSetup(buildSetupChecklist({ ...base, pixels: 0 }))).toBe("atencao");
  });
  it("só o pixel ilegível ou o status desconhecido: indeterminado", () => {
    expect(resumoSetup(buildSetupChecklist({ ...base, pixels: null }))).toBe("indeterminado");
    expect(resumoSetup(buildSetupChecklist({ ...base, account_status: undefined }))).toBe("indeterminado");
    expect(resumoSetup(buildSetupChecklist({ ...base, pixels: null, account_status: undefined }))).toBe("atencao");
    expect(resumoSetup(buildSetupChecklist({ ...base, pixels: null, pages: 0 }))).toBe("atencao");
  });
});

describe("volumeCap", () => {
  const agora = new Date("2026-12-01T12:00:00Z");
  const antes = (d: number) => new Date(agora.getTime() - d * 86_400_000).toISOString();
  const v = (o: Partial<Parameters<typeof volumeCap>[0]>) => volumeCap({ pico: 10, picoDia: "2026-11-20", ultimoUpload: antes(1), bmCreatedAt: antes(400), agora, ...o });

  it("normal: cap é o dobro do pico, faixa verde", () => {
    const r = v({});
    expect(r).toMatchObject({ cap: 20, reason: "normal", diasSemUpload: 1, pausa: "none", bmIdade: 400, bmNivel: "safe" });
    expect(r.faixa).toEqual({ tom: "ok", titulo: null, texto: "Sugestão de hoje: até 20 anúncios (2× do seu pico de 10)." });
  });
  it("sem histórico: cap 1", () => {
    expect(v({ pico: 0, picoDia: null, ultimoUpload: null })).toMatchObject({ cap: 1, reason: "no_history", diasSemUpload: null, pausa: "none", faixa: { titulo: "Conta sem histórico" } });
  });
  it("pausa nos limites de 15/30/90 dias", () => {
    expect([15, 16, 30, 31, 90, 91].map((d) => v({ ultimoUpload: antes(d) }).pausa)).toEqual(["none", "amarelo", "amarelo", "laranja", "laranja", "vermelho"]);
  });
  it("idade da BM nos limites de 7/30 dias e sem dado", () => {
    expect([6, 7, 29, 30].map((d) => v({ bmCreatedAt: antes(d) }).bmNivel)).toEqual(["block", "warn", "warn", "safe"]);
    expect(v({ bmCreatedAt: null })).toMatchObject({ bmIdade: null, bmNivel: null });
  });
  it("prioridade da faixa: BM nova > 90 dias > BM recente > 30 > 15", () => {
    expect(v({ bmCreatedAt: antes(3), ultimoUpload: antes(100) }).faixa).toMatchObject({ tom: "perigo", titulo: "BM muito recente" });
    expect(v({ bmCreatedAt: antes(10), ultimoUpload: antes(100) }).faixa.titulo).toBe("Conta sem atividade há mais de 90 dias");
    expect(v({ bmCreatedAt: antes(10), ultimoUpload: antes(40) }).faixa.titulo).toBe("BM recente");
    expect(v({ ultimoUpload: antes(40) }).faixa.titulo).toBe("Conta sem atividade há mais de 30 dias");
    expect(v({ ultimoUpload: antes(20) }).faixa.titulo).toBe("Conta sem atividade recente");
  });
});
