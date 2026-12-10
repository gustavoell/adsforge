import { describe, expect, it } from "vitest";
import { activeTab } from "@/app/(app)/configuracoes/settings-tabs";

describe("activeTab", () => {
  it("subfolders mark their own tab; plans and cancel stay under Financeiro", () => {
    expect(activeTab("/configuracoes/pagamento", null, false)).toBe("pagamento");
    expect(activeTab("/configuracoes/pagamento/cancelar", "equipe", true)).toBe("pagamento");
    expect(activeTab("/configuracoes/planos", null, false)).toBe("pagamento");
    expect(activeTab("/configuracoes/automacao", null, false)).toBe("automacao");
    expect(activeTab("/configuracoes/protecao", null, false)).toBe("protecao");
    expect(activeTab("/configuracoes/integracoes", null, false)).toBe("integracoes");
  });
  it("at the root it follows ?aba=, with Equipe only for the owner and Conta as default", () => {
    expect(activeTab("/configuracoes", null, false)).toBe("conta");
    expect(activeTab("/configuracoes", "notificacoes", false)).toBe("notificacoes");
    expect(activeTab("/configuracoes", "equipe", true)).toBe("equipe");
    expect(activeTab("/configuracoes", "equipe", false)).toBe("conta");
    expect(activeTab("/configuracoes", "xyz", true)).toBe("conta");
  });
});
