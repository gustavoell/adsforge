import { describe, expect, it } from "vitest";
import { accountsWithIssues, longDate, spDay, buildAlerts, firstName, dailyCounts } from "@/lib/dashboard";

describe("dates", () => {
  it("uses the São Paulo day (02:00 UTC is still the previous day)", () => {
    expect(spDay(new Date("2026-11-22T02:00:00Z"))).toBe("2026-11-21");
    expect(longDate(new Date("2026-11-22T15:00:00Z"))).toBe("domingo, 22 de novembro de 2026");
  });
  it("first name", () => {
    expect(firstName("  Maria da Silva ")).toBe("Maria");
    expect(firstName(null)).toBe("");
  });
});

describe("dailyCounts", () => {
  const now = new Date("2026-11-22T15:00:00Z");
  const rows = [{ day: "2026-11-22", level: "campaign", n: 2 }, { day: "2026-11-22", level: "ad", n: "5" }, { day: "2026-11-20", level: "campaign", n: 1 }, { day: "2026-10-01", level: "campaign", n: 9 }];
  it("has N days ending today, with zeros and a sum per level", () => {
    const s = dailyCounts(rows, 7, now);
    expect(s).toHaveLength(7);
    expect(s[6]).toEqual({ iso: "2026-11-22", campanhas: 2, anuncios: 5 });
    expect(s[4]).toEqual({ iso: "2026-11-20", campanhas: 1, anuncios: 0 });
    expect(s[0].iso).toBe("2026-11-16");
    expect(s.reduce((t, d) => t + d.campanhas, 0)).toBe(3); // 10/01 falls outside the window
  });
  it("a larger window includes older days", () => {
    expect(dailyCounts(rows, 90, now).reduce((t, d) => t + d.campanhas, 0)).toBe(12);
  });
});

describe("buildAlerts", () => {
  const account = (o: object) => ({ status: "ativa", payment_state: "ok", archived: false, ...o });
  it("all good = empty", () => {
    expect(buildAlerts([{ status: "ok" }], [account({})], 0)).toEqual([]);
  });
  it("counts issues ignoring archived accounts", () => {
    expect(accountsWithIssues([account({ status: "desativada" }), account({ payment_state: " " }), account({ status: "desativada", archived: true }), account({})])).toBe(2);
  });
  it("aggregates by type, in the reference order, with singular and plural", () => {
    const a = buildAlerts([{ status: "expired" }, { status: "error" }], [account({ status: "desativada" }), account({ payment_state: "" })], 1);
    expect(a.map((x) => [x.t, x.href, x.tone])).toEqual([
      ["2 perfis vencidos", "/conexoes", "aviso"],
      ["2 contas com problemas de pagamento", "/contas", "erro"],
      ["1 lote com falha", "/fila", "aviso"],
    ]);
    expect(buildAlerts([{ status: "expired" }], [account({ status: "x" })], 3).map((x) => x.t)).toEqual(["1 perfil vencido", "1 conta com problema", "3 lotes com falhas nas últimas 24h"]);
  });
});
