import { describe, expect, it } from "vitest";
import { abaAtiva } from "@/app/(app)/configuracoes/abas";

describe("abaAtiva", () => {
  it("subpastas marcam a própria aba; planos e cancelar ficam no Financeiro", () => {
    expect(abaAtiva("/configuracoes/pagamento", null, false)).toBe("pagamento");
    expect(abaAtiva("/configuracoes/pagamento/cancelar", "equipe", true)).toBe("pagamento");
    expect(abaAtiva("/configuracoes/planos", null, false)).toBe("pagamento");
    expect(abaAtiva("/configuracoes/automacao", null, false)).toBe("automacao");
    expect(abaAtiva("/configuracoes/protecao", null, false)).toBe("protecao");
    expect(abaAtiva("/configuracoes/integracoes", null, false)).toBe("integracoes");
  });
  it("na raiz segue o ?aba=, com Equipe só para o dono e Conta como padrão", () => {
    expect(abaAtiva("/configuracoes", null, false)).toBe("conta");
    expect(abaAtiva("/configuracoes", "notificacoes", false)).toBe("notificacoes");
    expect(abaAtiva("/configuracoes", "equipe", true)).toBe("equipe");
    expect(abaAtiva("/configuracoes", "equipe", false)).toBe("conta");
    expect(abaAtiva("/configuracoes", "xyz", true)).toBe("conta");
  });
});
