import { describe, expect, it } from "vitest";
import { contasComProblema, dataPorExtenso, diaSP, montarAlertas, primeiroNome, serieDiaria } from "@/lib/dashboard";

describe("datas", () => {
  it("usa o dia de São Paulo (02h UTC ainda é o dia anterior)", () => {
    expect(diaSP(new Date("2026-11-22T02:00:00Z"))).toBe("2026-11-21");
    expect(dataPorExtenso(new Date("2026-11-22T15:00:00Z"))).toBe("domingo, 22 de novembro de 2026");
  });
  it("primeiro nome", () => {
    expect(primeiroNome("  Maria da Silva ")).toBe("Maria");
    expect(primeiroNome(null)).toBe("");
  });
});

describe("serieDiaria", () => {
  const now = new Date("2026-11-22T15:00:00Z");
  const rows = [{ day: "2026-11-22", level: "campaign", n: 2 }, { day: "2026-11-22", level: "ad", n: "5" }, { day: "2026-11-20", level: "campaign", n: 1 }, { day: "2026-10-01", level: "campaign", n: 9 }];
  it("tem N dias terminando hoje, com zeros e soma por nível", () => {
    const s = serieDiaria(rows, 7, now);
    expect(s).toHaveLength(7);
    expect(s[6]).toEqual({ iso: "2026-11-22", campanhas: 2, anuncios: 5 });
    expect(s[4]).toEqual({ iso: "2026-11-20", campanhas: 1, anuncios: 0 });
    expect(s[0].iso).toBe("2026-11-16");
    expect(s.reduce((t, d) => t + d.campanhas, 0)).toBe(3); // 01/10 fica fora da janela
  });
  it("janela maior inclui dias mais antigos", () => {
    expect(serieDiaria(rows, 90, now).reduce((t, d) => t + d.campanhas, 0)).toBe(12);
  });
});

describe("montarAlertas", () => {
  const conta = (o: object) => ({ status: "ativa", payment_state: "ok", archived: false, ...o });
  it("tudo certo = vazio", () => {
    expect(montarAlertas([{ status: "ok" }], [conta({})], 0)).toEqual([]);
  });
  it("conta problemas ignorando arquivadas", () => {
    expect(contasComProblema([conta({ status: "desativada" }), conta({ payment_state: " " }), conta({ status: "desativada", archived: true }), conta({})])).toBe(2);
  });
  it("agrega por tipo, na ordem da referência, com singular e plural", () => {
    const a = montarAlertas([{ status: "expired" }, { status: "error" }], [conta({ status: "desativada" }), conta({ payment_state: "" })], 1);
    expect(a.map((x) => [x.t, x.href, x.tom])).toEqual([
      ["2 perfis vencidos", "/conexoes", "aviso"],
      ["2 contas com problemas de pagamento", "/contas", "erro"],
      ["1 lote com falha", "/fila", "aviso"],
    ]);
    expect(montarAlertas([{ status: "expired" }], [conta({ status: "x" })], 3).map((x) => x.t)).toEqual(["1 perfil vencido", "1 conta com problema", "3 lotes com falhas nas últimas 24h"]);
  });
});
