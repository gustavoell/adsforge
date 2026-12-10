import { describe, expect, it } from "vitest";
import { buildSetupChecklist, cleanupStatuses, summarizeSetup, selectCleanup, volumeCap, type CleanupCampaign } from "@/lib/meta/setup-rules";

const base = { account_status: 1, funding_source_details: { display_string: "Visa *1234" }, currency: "BRL", timezone_name: "America/Sao_Paulo", spend_cap: "0", amount_spent: "500", pixels: 1, pages: 2 };
const state = (d: Parameters<typeof buildSetupChecklist>[0], id: string) => buildSetupChecklist(d).find((i) => i.id === id)?.state;

describe("buildSetupChecklist", () => {
  it("complete account: all ok", () => {
    expect(buildSetupChecklist(base).every((i) => i.state === "ok")).toBe(true);
  });
  it("disabled status shows the reason", () => {
    const s = buildSetupChecklist({ ...base, account_status: 2, disable_reason: 3 }).find((i) => i.id === "status")!;
    expect(s.state).toBe("erro");
    expect(s.detail).toContain("risco de pagamento");
  });
  it("no payment method, no page: error", () => {
    expect(state({ ...base, funding_source_details: null }, "pagamento")).toBe("erro");
    expect(state({ ...base, pages: 0 }, "pagina")).toBe("erro");
  });
  it("spend cap: warning above 90%, error at 100%", () => {
    expect(state({ ...base, spend_cap: "1000", amount_spent: "900" }, "limite")).toBe("ok");
    expect(state({ ...base, spend_cap: "1000", amount_spent: "950" }, "limite")).toBe("aviso");
    expect(state({ ...base, spend_cap: "1000", amount_spent: "1000" }, "limite")).toBe("erro");
  });
  it("pixel: none or unreadable becomes a warning", () => {
    expect(state({ ...base, pixels: 0 }, "pixel")).toBe("aviso");
    expect(state({ ...base, pixels: null }, "pixel")).toBe("aviso");
  });
});

describe("selectCleanup", () => {
  const now = Date.parse("2026-11-22T00:00:00Z");
  const c = (id: string, s: string, days: number): CleanupCampaign => ({ id, name: id, effective_status: s, created_time: new Date(now - days * 86_400_000).toISOString() });
  const list = [c("a", "ACTIVE", 100), c("p", "PAUSED", 100), c("w", "WITH_ISSUES", 100), c("r", "ARCHIVED", 100), c("i", "IN_PROCESS", 100), c("novo", "PAUSED", 2)];
  const ids = (o: Parameters<typeof selectCleanup>[1]) => selectCleanup(list, { now, ...o }).map((x) => x.id);

  it("never includes ACTIVE, in any filter", () => {
    for (const filter of ["pausadas", "sem_entrega", "exceto_ativas"] as const)
      for (const action of ["ARCHIVED", "DELETED"] as const) {
        expect(ids({ filter, action })).not.toContain("a");
        expect(cleanupStatuses(filter, action)).not.toContain("ACTIVE");
      }
  });
  it("filters by status", () => {
    expect(ids({ filter: "pausadas", action: "ARCHIVED" })).toEqual(["p", "novo"]);
    expect(ids({ filter: "sem_entrega", action: "ARCHIVED" })).toEqual(["p", "w", "novo"]);
    expect(ids({ filter: "exceto_ativas", action: "ARCHIVED" })).toEqual(["p", "w", "novo"]); // archiving what is already archived makes no sense; in-process stays out
    expect(ids({ filter: "exceto_ativas", action: "DELETED" })).toEqual(["p", "w", "r", "novo"]);
  });
  it("minimum age in days; no date means excluded", () => {
    expect(ids({ filter: "pausadas", action: "ARCHIVED", days: 30 })).toEqual(["p"]);
    expect(selectCleanup([{ id: "x", name: "x", effective_status: "PAUSED" }], { filter: "pausadas", action: "ARCHIVED", days: 1, now })).toEqual([]);
  });
});

describe("summarizeSetup", () => {
  it("all ok, error and warning", () => {
    expect(summarizeSetup(buildSetupChecklist(base))).toBe("ok");
    expect(summarizeSetup(buildSetupChecklist({ ...base, pages: 0 }))).toBe("atencao");
    expect(summarizeSetup(buildSetupChecklist({ ...base, pixels: 0 }))).toBe("atencao");
  });
  it("only the unreadable pixel or the unknown status: indeterminate", () => {
    expect(summarizeSetup(buildSetupChecklist({ ...base, pixels: null }))).toBe("indeterminado");
    expect(summarizeSetup(buildSetupChecklist({ ...base, account_status: undefined }))).toBe("indeterminado");
    expect(summarizeSetup(buildSetupChecklist({ ...base, pixels: null, account_status: undefined }))).toBe("atencao");
    expect(summarizeSetup(buildSetupChecklist({ ...base, pixels: null, pages: 0 }))).toBe("atencao");
  });
});

describe("volumeCap", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const v = (o: Partial<Parameters<typeof volumeCap>[0]>) => volumeCap({ peak: 10, peakDay: "2026-11-20", lastUpload: ago(1), bmCreatedAt: ago(400), now, ...o });

  it("normal: cap is twice the peak, green band", () => {
    const r = v({});
    expect(r).toMatchObject({ cap: 20, reason: "normal", daysSinceUpload: 1, pause: "none", bmAgeDays: 400, bmLevel: "safe" });
    expect(r.band).toEqual({ tone: "ok", title: null, text: "Sugestão de hoje: até 20 anúncios (2× do seu pico de 10)." });
  });
  it("no history: cap 1", () => {
    expect(v({ peak: 0, peakDay: null, lastUpload: null })).toMatchObject({ cap: 1, reason: "no_history", daysSinceUpload: null, pause: "none", band: { title: "Conta sem histórico" } });
  });
  it("pause at the 15/30/90-day boundaries", () => {
    expect([15, 16, 30, 31, 90, 91].map((d) => v({ lastUpload: ago(d) }).pause)).toEqual(["none", "amarelo", "amarelo", "laranja", "laranja", "vermelho"]);
  });
  it("BM age at the 7/30-day boundaries and with no data", () => {
    expect([6, 7, 29, 30].map((d) => v({ bmCreatedAt: ago(d) }).bmLevel)).toEqual(["block", "warn", "warn", "safe"]);
    expect(v({ bmCreatedAt: null })).toMatchObject({ bmAgeDays: null, bmLevel: null });
  });
  it("band priority: new BM > 90 days > recent BM > 30 > 15", () => {
    expect(v({ bmCreatedAt: ago(3), lastUpload: ago(100) }).band).toMatchObject({ tone: "perigo", title: "BM muito recente" });
    expect(v({ bmCreatedAt: ago(10), lastUpload: ago(100) }).band.title).toBe("Conta sem atividade há mais de 90 dias");
    expect(v({ bmCreatedAt: ago(10), lastUpload: ago(40) }).band.title).toBe("BM recente");
    expect(v({ lastUpload: ago(40) }).band.title).toBe("Conta sem atividade há mais de 30 dias");
    expect(v({ lastUpload: ago(20) }).band.title).toBe("Conta sem atividade recente");
  });
});
