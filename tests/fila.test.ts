import { describe, expect, it } from "vitest";
import { exportRows, inTab, tabOf } from "@/lib/fila";

describe("fila", () => {
  it("agrupa status em abas", () => {
    expect(tabOf("publishing")).toBe("fila");
    expect(tabOf("partial")).toBe("concluidos");
    expect(inTab("failed", "todos")).toBe(true);
    expect(inTab("failed", "cancelados")).toBe(false);
  });
  it("exporta com cabeçalho e rótulos em pt-BR", () => {
    const r = exportRows([{ job: "L1", level: "ad", name: "Anúncio 1", account: "Conta", status: "failed", error: null }]);
    expect(r[0]).toEqual(["Lote", "Nível", "Nome", "Conta", "Status", "Erro"]);
    expect(r[1]).toEqual(["L1", "Anúncio", "Anúncio 1", "Conta", "Falhou", ""]);
  });
});
