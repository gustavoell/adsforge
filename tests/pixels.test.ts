import { describe, expect, it } from "vitest";
import { matchesAccountStatus, isInUse, filterAccounts, parseBmId, pixelErrorMessage, summarizeResults, NO_BM, pixelState, type TargetAccount } from "@/app/(app)/pixels/pixel-rules";

const accounts: TargetAccount[] = [
  { fb: "111", name: "CA 01", bmId: "9", bmName: "Loja X", active: true },
  { fb: "222", name: "CA 02", bmId: "9", bmName: "Loja X", active: false },
  { fb: "333", name: "Pessoal", bmId: null, bmName: null, active: true },
];
const f = { q: "", bm: "", activeOnly: false, hideExisting: false, existing: new Set<string>() };
const ids = (r: TargetAccount[]) => r.map((c) => c.fb);

describe("pixels", () => {
  it("state from last_fired_time", () => {
    const now = Date.parse("2026-11-22T12:00:00Z");
    expect(pixelState(undefined, now)).toBe("nunca");
    expect(pixelState("2026-11-20T10:00:00+0000", now)).toBe("recebendo");
    expect(pixelState("2026-11-01T10:00:00+0000", now)).toBe("parado");
    expect(pixelState("2026-11-20T10:00:00+0000", now, true)).toBe("indisponivel");
  });
  it("in use: queued within 30 days or an event within 7", () => {
    const now = Date.parse("2026-11-22T12:00:00Z");
    expect(isInUse("recebendo", null, now)).toBe(true);
    expect(isInUse("parado", "2026-11-01T00:00:00Z", now)).toBe(true);
    expect(isInUse("parado", "2026-10-01T00:00:00Z", now)).toBe(false);
    expect(isInUse(undefined, undefined, now)).toBe(false);
  });
  it("account status in the Accounts tab", () => {
    expect(matchesAccountStatus("ativa", "ativas")).toBe(true);
    expect(matchesAccountStatus("desativada", "desativadas")).toBe(true);
    expect(matchesAccountStatus("pendente", "pendencia")).toBe(true);
    expect(matchesAccountStatus("ativa", "pendencia")).toBe(false);
    expect(matchesAccountStatus(null, "pendencia")).toBe(false);
    expect(matchesAccountStatus(null, "todas")).toBe(true);
  });
  it("filters accounts: search, BM, active and 'already has'", () => {
    expect(ids(filterAccounts(accounts, { ...f, q: "act_22" }))).toEqual(["222"]);
    expect(ids(filterAccounts(accounts, { ...f, q: "loja" }))).toEqual(["111", "222"]);
    expect(ids(filterAccounts(accounts, { ...f, bm: NO_BM }))).toEqual(["333"]);
    expect(ids(filterAccounts(accounts, { ...f, activeOnly: true }))).toEqual(["111", "333"]);
    expect(ids(filterAccounts(accounts, { ...f, hideExisting: true, existing: new Set(["111"]) }))).toEqual(["222", "333"]);
    expect(ids(filterAccounts(accounts, { ...f, q: "loja pixel", pixels: new Map([["333", [{ id: "777", name: "Loja Pixel" }]]]) }))).toEqual(["333"]);
    expect(ids(filterAccounts(accounts, { ...f, q: "777", pixels: new Map([["333", [{ id: "777", name: "Loja Pixel" }]]]) }))).toEqual(["333"]);
  });
  it("BM ID and messages", () => {
    expect(parseBmId(" 123456789 ")).toBe("123456789");
    expect(parseBmId("act_123")).toBeNull();
    expect(pixelErrorMessage({ kind: "permission", userMessage: "(#200)" })).toMatch(/business_management/);
    expect(pixelErrorMessage({ kind: "invalid", userMessage: "Conta inválida" })).toBe("Conta inválida");
    expect(pixelErrorMessage(new Error("x"))).toBe("Falha ao falar com a Meta.");
    expect(summarizeResults([{ alvo: "1", ok: true }, { alvo: "2", ok: false, erro: "x" }])).toBe("1 feito · 1 com erro");
    expect(summarizeResults([])).toBe("Nada feito");
  });
});
