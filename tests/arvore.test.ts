import { describe, expect, it } from "vitest";
import { montarArvore, type ItemArvore } from "@/app/(app)/fila/arvore";

const it_ = (id: string, level: string, parentId: string | null, status = "done", accountId = "a1"): ItemArvore =>
  ({ id, level, name: id, status, error: null, parentId, accountId, account: `Conta ${accountId}` });

describe("árvore do lote na fila", () => {
  it("agrupa por conta e encaixa campanha > conjunto > anúncio", () => {
    const r = montarArvore([it_("c1", "campaign", null), it_("s1", "adset", "c1"), it_("ad1", "ad", "s1"), it_("ad2", "ad", "s1", "failed")]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ nome: "Conta a1", nivel: "conta", status: "failed" });
    expect(r[0].filhos.map((f) => f.id)).toEqual(["c1"]);
    expect(r[0].filhos[0].filhos[0].filhos.map((f) => f.id)).toEqual(["ad1", "ad2"]);
  });

  it("conta concluída só quando tudo terminou; pai fora da lista vira raiz", () => {
    const r = montarArvore([it_("c1", "campaign", null, "done", "a1"), it_("s9", "adset", "sumiu", "pending", "a2")]);
    expect(r.map((c) => c.status)).toEqual(["done", "pending"]);
    expect(r[1].filhos.map((f) => f.id)).toEqual(["s9"]);
  });
});
