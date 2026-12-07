import { describe, expect, it } from "vitest";
import { actionLabel, detalheTexto, tipoLabel } from "@/lib/labels";

describe("Histórico e notificações em texto", () => {
  it("detalhe do log vira texto, sem JSON, null nem lista crua", () => {
    expect(detalheTexto({ total: 3, contas: 1, ativar: false })).toBe("Itens: 3 · Contas: 1 · Ativar: Não");
    expect(detalheTexto({ status: "done", done: 3, failed: 0 })).toBe("Status: Concluído · Sucesso: 3 · Falhas: 0");
    expect(detalheTexto({ error: "Token inválido", detail: { error: null } })).toBe("Erro: Token inválido");
    expect(detalheTexto({ ids: ["a", "b"], destino: "Pasta" })).toBe("Itens: 2 · Destino: Pasta");
    expect(detalheTexto({ kind: "targeting", origem: "d4527e93-6fe0-4767-aaed-cea96e70bb40" })).toBe("Tipo: Público · Origem: d4527e93");
    expect(detalheTexto({ nome: "Oferta", dominios: 2, ativo: true })).toBe("Nome: Oferta · Domínios: 2 · Ativo: Sim");
    expect(detalheTexto(null)).toBe("");
  });
  it("falha não aparece com o rótulo de sucesso", () => {
    expect(actionLabel("conexao.sincronizar")).toBe("Perfil sincronizado");
    expect(actionLabel("conexao.sincronizar", "erro")).toBe("Falha ao sincronizar o perfil");
    expect(actionLabel("preset.criar", "erro")).toBe("Falha: Preset criado");
    expect(actionLabel("lote.lixeira")).toBe("Lote movido para a lixeira");
    expect(actionLabel("protecao.criar")).toBe("Proteção criada");
    expect(tipoLabel("landing_protection")).toBe("Proteção");
  });
});
