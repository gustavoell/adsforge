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
