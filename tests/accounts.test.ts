import { describe, expect, it } from "vitest";
import { noPayment, spentByCurrency } from "@/lib/accounts";

describe("accounts", () => {
  it("sums spend per currency and ignores nulls", () => {
    expect(spentByCurrency([
      { amount_spent: 100, currency: "BRL" }, { amount_spent: 50, currency: "BRL" },
      { amount_spent: 7, currency: "USD" }, { amount_spent: null, currency: "EUR" },
    ])).toEqual([{ currency: "BRL", total: 150 }, { currency: "USD", total: 7 }]);
  });
  it("payment alert", () => {
    expect(noPayment(null, "2026-01-01")).toBe(true);
    expect(noPayment("  ", "2026-01-01")).toBe(true);
    expect(noPayment("Visa *1234", "2026-01-01")).toBe(false);
    expect(noPayment(null, null)).toBe(false); // never synced
  });
});

describe("account status and timezone", () => {
  it("label by code and normalized old values", async () => {
    const { ACCOUNT_STATUS, normStatus } = await import("@/lib/accounts");
    expect(ACCOUNT_STATUS[normStatus("3")!].label).toBe("Pendente");
    expect(ACCOUNT_STATUS[normStatus("100")!].label).toBe("Pendente fechamento");
    expect(ACCOUNT_STATUS.desativada.label).toBe("Bloqueada");
    expect(ACCOUNT_STATUS.sumiu.label).toBe("Não atualizada");
  });
  it("IANA timezone becomes UTC±N", async () => {
    const { utcOffsetLabel } = await import("@/lib/accounts");
    const jan = new Date("2026-01-15T12:00:00Z");
    expect(utcOffsetLabel("America/Sao_Paulo", jan)).toBe("UTC-3");
    expect(utcOffsetLabel("America/New_York", jan)).toBe("UTC-5");
    expect(utcOffsetLabel("Etc/UTC", jan)).toBe("UTC+0");
    expect(utcOffsetLabel("Fuso/Invalido", jan)).toBe("Fuso/Invalido");
    expect(utcOffsetLabel(null)).toBeNull();
  });
});
