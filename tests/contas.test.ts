import { describe, expect, it } from "vitest";
import { noPayment, spentByCurrency } from "@/lib/contas";

describe("contas", () => {
  it("soma gasto por moeda e ignora nulos", () => {
    expect(spentByCurrency([
      { amount_spent: 100, currency: "BRL" }, { amount_spent: 50, currency: "BRL" },
      { amount_spent: 7, currency: "USD" }, { amount_spent: null, currency: "EUR" },
    ])).toEqual([{ currency: "BRL", total: 150 }, { currency: "USD", total: 7 }]);
  });
  it("alerta de pagamento", () => {
    expect(noPayment(null, "2026-01-01")).toBe(true);
    expect(noPayment("  ", "2026-01-01")).toBe(true);
    expect(noPayment("Visa *1234", "2026-01-01")).toBe(false);
    expect(noPayment(null, null)).toBe(false); // nunca sincronizada
  });
});

describe("status e fuso da conta", () => {
  it("rótulo por código e valores antigos normalizados", async () => {
    const { STATUS_CONTA, normStatus } = await import("@/lib/contas");
    expect(STATUS_CONTA[normStatus("3")!].label).toBe("Pendente");
    expect(STATUS_CONTA[normStatus("100")!].label).toBe("Pendente fechamento");
    expect(STATUS_CONTA.desativada.label).toBe("Bloqueada");
    expect(STATUS_CONTA.sumiu.label).toBe("Não atualizada");
  });
  it("fuso IANA vira UTC±N", async () => {
    const { utcOffsetLabel } = await import("@/lib/contas");
    const jan = new Date("2026-01-15T12:00:00Z");
    expect(utcOffsetLabel("America/Sao_Paulo", jan)).toBe("UTC-3");
    expect(utcOffsetLabel("America/New_York", jan)).toBe("UTC-5");
    expect(utcOffsetLabel("Etc/UTC", jan)).toBe("UTC+0");
    expect(utcOffsetLabel("Fuso/Invalido", jan)).toBe("Fuso/Invalido");
    expect(utcOffsetLabel(null)).toBeNull();
  });
});
