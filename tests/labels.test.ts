import { describe, expect, it } from "vitest";
import { actionLabel, detailText, targetTypeLabel } from "@/lib/labels";

describe("History and notifications as text", () => {
  it("log detail becomes text, without JSON, null or a raw list", () => {
    expect(detailText({ total: 3, contas: 1, ativar: false })).toBe("Itens: 3 · Contas: 1 · Ativar: Não");
    expect(detailText({ status: "done", done: 3, failed: 0 })).toBe("Status: Concluído · Sucesso: 3 · Falhas: 0");
    expect(detailText({ error: "Token inválido", detail: { error: null } })).toBe("Erro: Token inválido");
    expect(detailText({ ids: ["a", "b"], destino: "Pasta" })).toBe("Itens: 2 · Destino: Pasta");
    expect(detailText({ kind: "targeting", origem: "d4527e93-6fe0-4767-aaed-cea96e70bb40" })).toBe("Tipo: Público · Origem: d4527e93");
    expect(detailText({ nome: "Oferta", dominios: 2, ativo: true })).toBe("Nome: Oferta · Domínios: 2 · Ativo: Sim");
    expect(detailText(null)).toBe("");
  });
  it("a failure does not show with the success label", () => {
    expect(actionLabel("conexao.sincronizar")).toBe("Perfil sincronizado");
    expect(actionLabel("conexao.sincronizar", "erro")).toBe("Falha ao sincronizar o perfil");
    expect(actionLabel("preset.criar", "erro")).toBe("Falha: Preset criado");
    expect(actionLabel("lote.lixeira")).toBe("Lote movido para a lixeira");
    expect(actionLabel("protecao.criar")).toBe("Proteção criada");
    expect(targetTypeLabel("landing_protection")).toBe("Proteção");
  });
});
