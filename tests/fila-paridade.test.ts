import { describe, expect, it } from "vitest";
import { errorKindOf } from "@/lib/bulk/queue";
import { erroAmigavel, inTab, summarizeItems } from "@/lib/fila";

describe("fila: paridade com a referência", () => {
  it("Concluídos traz todo lote terminado; Com Falha, os que têm item falho", () => {
    expect(["done", "partial", "failed", "running", "canceled"].map((s) => inTab(s, "concluidos"))).toEqual([true, true, true, false, false]);
    expect(["done", "partial", "failed", "canceled"].map((s) => inTab(s, "falha"))).toEqual([false, true, true, false]);
    expect(inTab("failed", "falha", true)).toBe(false); // apagado só na lixeira
    expect(inTab("publishing", "fila")).toBe(true);
  });
  it("conta as páginas distintas do lote", () => {
    const r = (page_id: string | null) => ({ ad_account_id: "a", level: "ad", status: "done", error_kind: null, started_at: null, page_id });
    expect(summarizeItems([r("p1"), r("p2"), r("p1"), r(null)]).pages).toBe(2);
    expect(summarizeItems([]).pages).toBe(0);
  });
  it("classe do erro: código/subcódigo, código, texto e por fim o kind", () => {
    expect(errorKindOf("invalid", 100, 1359207)).toBe("permissao"); // público indisponível: User Permission → client_infra
    expect(errorKindOf("invalid", 100, 1359188)).toBe("pagamento");
    expect(errorKindOf("invalid", 100, 1885316)).toBe("conta_desativada");
    expect(errorKindOf("invalid", 100, 3858258)).toBe("infra");
    expect(errorKindOf("rate_limit", 80004, 2446079)).toBe("limite");
    expect(errorKindOf("auth", 190, 999)).toBe("conexao"); // subcódigo fora da tabela cai no código
    expect(errorKindOf("unknown", 294)).toBe("conta_desativada");
    expect(errorKindOf("invalid", 100, 1, "Your account has been disabled")).toBe("conta_desativada");
    expect(errorKindOf("invalid", 100, 1, "Ad set failed to create")).toBe("cascata");
    expect(errorKindOf("invalid", 100, 1885272, "policy")).toBe("outro"); // tabela vence o texto
    expect(errorKindOf("permission", undefined, undefined, "algo")).toBe("permissao");
    expect(errorKindOf("invalid", 100)).toBe("outro");
  });
  it("texto amigável só para o código conhecido", () => {
    expect(erroAmigavel(100, 1359207)).toMatch(/^Público personalizado indisponível/);
    expect([erroAmigavel(100, 1), erroAmigavel(null, 1359207), erroAmigavel(100)]).toEqual([undefined, undefined, undefined]);
  });
});
