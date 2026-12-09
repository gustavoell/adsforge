import { describe, expect, it } from "vitest";
import { avaliarLimite, novosPorPagina, verificarLimiteAnuncios, type DepsLimite } from "@/lib/bulk/limite-anuncios";
import { MetaError } from "@/lib/meta/client";
import type { PlannedItem } from "@/lib/bulk/expand";

describe("avaliarLimite", () => {
  const av = (atual: number, pendentes: number, novos: number, limite: number | null) => avaliarLimite({ atual, pendentes, novos, limite }).status;

  it("abaixo de 80% passa; exatamente 80% já avisa", () => {
    expect(av(150, 0, 49, 250)).toBe("ok"); // 199/250
    expect(av(150, 0, 50, 250)).toBe("aviso"); // 200/250 = 80%
    expect(av(27, 0, 0, 35)).toBe("ok");
    expect(av(28, 0, 0, 35)).toBe("aviso"); // 0.8 * 35 em ponto flutuante dá 28.000000000000004
  });
  it("exatamente no limite ainda publica (com aviso); um acima bloqueia", () => {
    expect(av(200, 0, 50, 250)).toBe("aviso");
    expect(av(200, 0, 51, 250)).toBe("bloqueio");
  });
  it("a fila conta: o que está na fila e os novos somam ao uso da Meta", () => {
    expect(avaliarLimite({ atual: 240, pendentes: 30, novos: 50, limite: 250 })).toEqual({ status: "bloqueio", total: 320, limite: 250 });
    expect(av(100, 101, 0, 250)).toBe("aviso");
  });
  it("limite desconhecido (null) ou 0 nunca bloqueia", () => {
    expect(av(5000, 10, 300, null)).toBe("ok");
    expect(av(5000, 10, 300, 0)).toBe("ok");
  });
});

describe("novosPorPagina", () => {
  it("conta só anúncios, por página", () => {
    const it = (level: PlannedItem["level"], pageId?: string): PlannedItem => ({ key: Math.random().toString(), level, adAccountId: "a", name: "", payload: pageId ? { pageId } : {} });
    expect(novosPorPagina([it("campaign"), it("adset"), it("ad", "1"), it("ad", "1"), it("ad", "2"), it("ad", "")])).toEqual(new Map([["1", 2], ["2", 1]]));
  });
});

describe("verificarLimiteAnuncios", () => {
  const linha = (actor: string, running: number, limit: number) => ({ actor_id: actor, ads_running_or_in_review_count: running, limit_on_ads_running_or_in_review: limit });
  const base = (o: Partial<DepsLimite> = {}): DepsLimite => ({
    contas: [{ id: "c1", nome: "Conta 1" }],
    novos: new Map([["111", 50]]),
    nomesPaginas: { "111": "Loja X" },
    lerVolume: async () => [linha("111", 240, 250)],
    contarPendentes: async () => new Map([["111", 30]]),
    ativar: true,
    ...o,
  });

  it("bloqueia com a conta do uso, da fila e dos novos", async () => {
    expect(await verificarLimiteAnuncios(base())).toEqual({
      bloqueios: ["Página Loja X: 240 em veiculação/análise + 30 na fila + 50 novos excede o limite de 250."], avisos: [],
    });
  });
  it("acima de 80% só avisa", async () => {
    expect(await verificarLimiteAnuncios(base({ lerVolume: async () => [linha("111", 140, 250)] }))).toEqual({
      bloqueios: [], avisos: ["Página Loja X: 140 em veiculação/análise + 30 na fila + 50 novos = 220 de 250 (88% do limite)."],
    });
  });
  it("os novos de todas as contas somam no limite da página; vale o limite mais apertado entre as contas", async () => {
    const r = await verificarLimiteAnuncios(base({
      contas: [{ id: "c1", nome: "Conta 1" }, { id: "c2", nome: "Conta 2" }],
      novos: new Map([["111", 10]]),
      contarPendentes: async () => new Map(),
      lerVolume: async (id) => (id === "c1" ? [linha("111", 90, 250)] : [{ ...linha("111", 90, 250), ad_limit_set_by_page_admin: 95, ads_running_or_in_review_count_subject_to_limit_set_by_page: 90 }]),
    }));
    expect(r.bloqueios).toEqual(["Página Loja X: 90 em veiculação/análise + 0 na fila + 10 novos excede o limite de 95."]);
  });
  it("falha da Meta (limite de chamadas) não bloqueia: avisa que não verificou", async () => {
    const r = await verificarLimiteAnuncios(base({ lerVolume: async () => { throw new MetaError("x", 17, "rate_limit", "x", undefined, undefined, "User request limit reached"); } }));
    expect(r.bloqueios).toEqual([]);
    expect(r.avisos).toEqual(["Conta Conta 1: não foi possível verificar o limite de anúncios (O Facebook pediu uma pausa (limite de chamadas). Tente de novo em alguns minutos; nada foi perdido.)"]);
  });
  it("sem token (motivo em texto) também só avisa, e as outras contas continuam sendo verificadas", async () => {
    const r = await verificarLimiteAnuncios(base({
      contas: [{ id: "c1", nome: "Conta 1" }, { id: "c2", nome: "Conta 2" }],
      lerVolume: async (id) => (id === "c1" ? "A conta não tem conexão." : [linha("111", 240, 250)]),
    }));
    expect(r.avisos).toEqual(["Conta Conta 1: não foi possível verificar o limite de anúncios (A conta não tem conexão.)"]);
    expect(r.bloqueios).toHaveLength(1);
  });
  it("erro ao contar a fila: avisa e verifica só com a Meta e os novos", async () => {
    const r = await verificarLimiteAnuncios(base({ contarPendentes: async () => { throw new Error("db"); } }));
    expect(r.avisos[0]).toMatch(/Não foi possível contar os anúncios já na fila/);
    expect(r.bloqueios).toEqual(["Página Loja X: 240 em veiculação/análise + 0 na fila + 50 novos excede o limite de 250."]);
  });
  it("página que a Meta não listou fica sem limite conhecido: passa", async () => {
    expect(await verificarLimiteAnuncios(base({ lerVolume: async () => [linha("999", 250, 250)] }))).toEqual({ bloqueios: [], avisos: [] });
  });
  it("anúncios criados pausados não contam no limite da Meta: acima do limite só avisa", async () => {
    expect(await verificarLimiteAnuncios(base({ ativar: false }))).toEqual({
      bloqueios: [], avisos: ["Página Loja X: 240 em veiculação/análise + 30 na fila + 50 novos = 320 de 250. Os anúncios serão criados pausados e só contam no limite ao ativar."],
    });
  });
  it("a Meta demorando além do prazo não segura a publicação: as contas restantes viram aviso", async () => {
    let chamadas = 0;
    const r = await verificarLimiteAnuncios(base({
      contas: [{ id: "c1", nome: "Conta 1" }, { id: "c2", nome: "Conta 2" }],
      prazoMs: 20,
      lerVolume: () => { chamadas++; return new Promise(() => {}); },
    }));
    expect(r).toEqual({ bloqueios: [], avisos: [
      "Conta Conta 1: não foi possível verificar o limite de anúncios (tempo esgotado)",
      "Conta Conta 2: não foi possível verificar o limite de anúncios (tempo esgotado)",
    ] });
    expect(chamadas).toBe(1);
  });
  it("sem anúncio no plano não chama a Meta", async () => {
    let chamadas = 0;
    expect(await verificarLimiteAnuncios(base({ novos: new Map(), lerVolume: async () => { chamadas++; return []; } }))).toEqual({ bloqueios: [], avisos: [] });
    expect(chamadas).toBe(0);
  });
});
