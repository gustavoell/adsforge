import { describe, expect, it } from "vitest";
import { dataPorExtenso, diaSP, montarAlertas, primeiroNome, serieDiaria } from "@/lib/dashboard";

describe("datas", () => {
  it("usa o dia de SÃ£o Paulo (02h UTC ainda Ã© o dia anterior)", () => {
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
  it("tem N dias terminando hoje, com zeros e soma por nÃ­vel", () => {
    const s = serieDiaria(rows, 7, now);
    expect(s).toHaveLength(7);
    expect(s[6]).toEqual({ dia: "22/11", campanhas: 2, anuncios: 5 });
    expect(s[4]).toEqual({ dia: "20/11", campanhas: 1, anuncios: 0 });
    expect(s[0].dia).toBe("16/11");
    expect(s.reduce((t, d) => t + d.campanhas, 0)).toBe(3); // 01/10 fica fora da janela
  });
  it("janela maior inclui dias mais antigos", () => {
    expect(serieDiaria(rows, 90, now).reduce((t, d) => t + d.campanhas, 0)).toBe(12);
  });
});

describe("montarAlertas", () => {
  const conta = (o: object) => ({ id: "1", name: "Loja", nickname: null, status: "ativa", payment_state: "ok", archived: false, ...o });
  it("tudo certo = vazio", () => {
    expect(montarAlertas([{ id: "c", name: "A", status: "ok", last_error: null }], [conta({})])).toEqual([]);
  });
  it("conexÃ£o vencida/erro, conta desativada e conta sem pagamento", () => {
    const a = montarAlertas(
      [{ id: "c", name: "A", status: "expired", last_error: null }, { id: "d", name: "B", status: "error", last_error: "token" }],
      [conta({ id: "2", status: "desativada" }), conta({ id: "3", payment_state: "" }), conta({ id: "4", status: "desativada", archived: true })],
    );
    expect(a.map((x) => x.k)).toEqual(["cc", "cd", "a2", "p3"]);
    expect(a[0].t).toContain("vencido");
    expect(a[1].t).toContain("com erro: token");
  });
});
