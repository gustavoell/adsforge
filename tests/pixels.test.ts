import { describe, expect, it } from "vitest";
import { filtrarContas, idDeBm, mensagemPixel, resumoResultado, SEM_BM, situacaoPixel, type ContaAlvo } from "@/app/(app)/pixels/pixel-rules";

const contas: ContaAlvo[] = [
  { fb: "111", name: "CA 01", bmId: "9", bmName: "Loja X", ativa: true },
  { fb: "222", name: "CA 02", bmId: "9", bmName: "Loja X", ativa: false },
  { fb: "333", name: "Pessoal", bmId: null, bmName: null, ativa: true },
];
const f = { q: "", bm: "", soAtivas: false, esconder: false, jaTem: new Set<string>() };
const ids = (r: ContaAlvo[]) => r.map((c) => c.fb);

describe("pixels", () => {
  it("situação pelo last_fired_time", () => {
    const now = Date.parse("2026-11-22T12:00:00Z");
    expect(situacaoPixel(undefined, now)).toBe("nunca");
    expect(situacaoPixel("2026-11-20T10:00:00+0000", now)).toBe("recebendo");
    expect(situacaoPixel("2026-11-01T10:00:00+0000", now)).toBe("parado");
  });
  it("filtra contas: busca, BM, ativas e 'já têm'", () => {
    expect(ids(filtrarContas(contas, { ...f, q: "act_22" }))).toEqual(["222"]);
    expect(ids(filtrarContas(contas, { ...f, q: "loja" }))).toEqual(["111", "222"]);
    expect(ids(filtrarContas(contas, { ...f, bm: SEM_BM }))).toEqual(["333"]);
    expect(ids(filtrarContas(contas, { ...f, soAtivas: true }))).toEqual(["111", "333"]);
    expect(ids(filtrarContas(contas, { ...f, esconder: true, jaTem: new Set(["111"]) }))).toEqual(["222", "333"]);
  });
  it("ID de BM e mensagens", () => {
    expect(idDeBm(" 123456789 ")).toBe("123456789");
    expect(idDeBm("act_123")).toBeNull();
    expect(mensagemPixel({ kind: "permission", userMessage: "(#200)" })).toMatch(/business_management/);
    expect(mensagemPixel({ kind: "invalid", userMessage: "Conta inválida" })).toBe("Conta inválida");
    expect(mensagemPixel(new Error("x"))).toBe("Falha ao falar com a Meta.");
    expect(resumoResultado([{ alvo: "1", ok: true }, { alvo: "2", ok: false, erro: "x" }])).toBe("1 feito · 1 com erro");
    expect(resumoResultado([])).toBe("Nada feito");
  });
});
