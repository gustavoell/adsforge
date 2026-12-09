import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/auth/permissions";
import { novoOrcamento, resumoMassa } from "@/app/(app)/campanhas/massa";

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "dono" as Role, allowedAccountIds: new Set<string>() },
  // objeto devolvido pela Meta no GET de cada item (por id)
  objs: {} as Record<string, Record<string, unknown>>,
  calls: [] as { path: string; method: string; params?: Record<string, unknown> }[],
  activities: [] as Record<string, unknown>[],
  authFalha: new Set<string>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async (e: Record<string, unknown>) => void st.activities.push(e) }));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => ({ token: "TOK", appSecret: "SEC", fb: "act_999", currency: "BRL", proxy: null }),
}));
vi.mock("@/lib/meta/client", async (orig) => {
  const real = await orig<typeof import("@/lib/meta/client")>();
  return { ...real, graph: async (_t: string, path: string, o: { method?: string; params?: Record<string, unknown> } = {}) => {
    const method = o.method ?? "GET";
    st.calls.push({ path, method, params: o.params });
    if (st.authFalha.has(path)) throw new real.MetaError("expired", 190, "auth", "Sessão expirada");
    if (method !== "GET") return { success: true };
    return st.objs[path] ?? { account_id: "999", objective: "OUTCOME_SALES", optimization_goal: "OFFSITE_CONVERSIONS", status: "PAUSED" };
  } };
});

const { acaoEmMassa } = await import("@/app/(app)/campanhas/actions");

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const writes = () => st.calls.filter((c) => c.method !== "GET");

beforeEach(() => {
  st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() };
  st.objs = {};
  st.calls = [];
  st.activities = [];
  st.authFalha = new Set();
});

describe("novoOrcamento", () => {
  it("percentual parte do valor atual em centavos e arredonda", () => {
    expect(novoOrcamento({ daily_budget: "1055" }, { modo: "percentual", percentual: 10 }, "BRL")).toEqual({ ok: true, field: "daily_budget", minor: 1161 });
    expect(novoOrcamento({ lifetime_budget: "10000" }, { modo: "percentual", percentual: -15 }, "BRL")).toEqual({ ok: true, field: "lifetime_budget", minor: 8500 });
  });
  it("redução percentual nunca desce abaixo de 1 unidade da moeda", () => {
    expect(novoOrcamento({ daily_budget: "150" }, { modo: "percentual", percentual: -90 }, "BRL")).toMatchObject({ minor: 100 });
    expect(novoOrcamento({ daily_budget: "5" }, { modo: "percentual", percentual: -90 }, "JPY")).toMatchObject({ minor: 1 });
  });
  it("valor fixo mantém o tipo de orçamento do item", () => {
    expect(novoOrcamento({ daily_budget: "0", lifetime_budget: "5000" }, { modo: "valor", valor: 80 }, "BRL")).toEqual({ ok: true, field: "lifetime_budget", minor: 8000 });
  });
  it("recusa item sem orçamento próprio ou sem moeda", () => {
    expect(novoOrcamento({}, { modo: "percentual", percentual: 10 }, "BRL")).toMatchObject({ ok: false });
    expect(novoOrcamento({ daily_budget: "1000" }, { modo: "percentual", percentual: 10 }, null)).toMatchObject({ ok: false });
  });
});

describe("acaoEmMassa", () => {
  it("visualizador não executa nada", async () => {
    st.me.role = "visualizador";
    const r = await acaoEmMassa({ acao: "pausar", itens: [{ accountId: A, id: "111111", nivel: "campaign" }] });
    expect(r).toEqual({ ok: false, error: "Você não tem permissão para esta ação." });
    expect(st.calls).toEqual([]);
  });

  it("gestor: recusa só os itens da conta sem canAct e processa os demais", async () => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([A]) };
    const r = await acaoEmMassa({ acao: "pausar", itens: [
      { accountId: B, id: "222222", nivel: "campaign" },
      { accountId: A, id: "111111", nivel: "campaign" },
      { accountId: A, id: "111112", nivel: "campaign" },
    ] });
    expect(r).toEqual({ ok: true, resultados: [
      { id: "222222", ok: false, erro: "Sem permissão nesta conta." },
      { id: "111111", ok: true },
      { id: "111112", ok: true },
    ] });
    expect(writes()).toEqual([
      { path: "111111", method: "POST", params: { status: "PAUSED" } },
      { path: "111112", method: "POST", params: { status: "PAUSED" } },
    ]);
    expect(st.activities.at(-1)).toMatchObject({ action: "campanha.massa", result: "erro", detail: { acao: "pausar", total: 3, ok: 2, falhas: 1 } });
  });

  it("ativar exige a confirmação explícita", async () => {
    const itens = [{ accountId: A, id: "111111", nivel: "adset" as const }];
    expect(await acaoEmMassa({ acao: "ativar", itens })).toMatchObject({ ok: false });
    expect(await acaoEmMassa({ acao: "ativar", itens, confirmar: false })).toMatchObject({ ok: false });
    expect(st.calls).toEqual([]);
    expect(await acaoEmMassa({ acao: "ativar", itens, confirmar: true })).toEqual({ ok: true, resultados: [{ id: "111111", ok: true }] });
    expect(writes()).toEqual([{ path: "111111", method: "POST", params: { status: "ACTIVE" } }]);
  });

  it("limita o tamanho do lote", async () => {
    const itens = Array.from({ length: 101 }, (_, i) => ({ accountId: A, id: String(100000 + i), nivel: "ad" as const }));
    expect(await acaoEmMassa({ acao: "pausar", itens })).toEqual({ ok: false, error: "Selecione no máximo 100 itens por vez." });
    expect(st.calls).toEqual([]);
  });

  it("orçamento percentual usa o valor atual da Meta e pula quem não tem orçamento próprio", async () => {
    st.objs["111111"] = { account_id: "999", objective: "OUTCOME_SALES", daily_budget: "2000" };
    st.objs["111112"] = { account_id: "999", objective: "OUTCOME_SALES" };
    const r = await acaoEmMassa({ acao: "orcamento", orcamento: { modo: "percentual", percentual: 25 }, itens: [
      { accountId: A, id: "111111", nivel: "campaign" },
      { accountId: A, id: "111112", nivel: "campaign" },
    ] });
    expect(r).toMatchObject({ ok: true, resultados: [{ id: "111111", ok: true }, { id: "111112", ok: false }] });
    expect(writes()).toEqual([{ path: "111111", method: "POST", params: { daily_budget: 2500 } }]);
  });

  it("orçamento sem ajuste ou percentual zero é recusado", async () => {
    const itens = [{ accountId: A, id: "111111", nivel: "campaign" as const }];
    expect(await acaoEmMassa({ acao: "orcamento", itens })).toMatchObject({ ok: false });
    expect(await acaoEmMassa({ acao: "orcamento", itens, orcamento: { modo: "percentual", percentual: 0 } })).toMatchObject({ ok: false });
    expect(st.calls).toEqual([]);
  });

  it("token vencido interrompe só a conta afetada", async () => {
    st.authFalha = new Set(["111111"]);
    const r = await acaoEmMassa({ acao: "pausar", itens: [
      { accountId: A, id: "111111", nivel: "campaign" },
      { accountId: A, id: "111112", nivel: "campaign" },
      { accountId: B, id: "222222", nivel: "campaign" },
    ] });
    expect(r).toMatchObject({ ok: true, resultados: [
      { id: "111111", ok: false, erro: expect.stringContaining("token") },
      { id: "111112", ok: false, erro: expect.stringMatching(/^Não executado: .*token/) },
      { id: "222222", ok: true },
    ] });
    expect(st.calls.map((c) => c.path)).not.toContain("111112");
  });

  it("duplicar só vale para campanhas", async () => {
    st.objs["111111"] = { account_id: "999", objective: "OUTCOME_SALES", adsets: { summary: { total_count: 1 } }, ads: { summary: { total_count: 1 } } };
    const r = await acaoEmMassa({ acao: "duplicar", itens: [
      { accountId: A, id: "111111", nivel: "campaign" },
      { accountId: A, id: "333333", nivel: "adset" },
    ] });
    expect(r).toMatchObject({ ok: true, resultados: [{ id: "111111", ok: true }, { id: "333333", ok: false }] });
    expect(writes()).toEqual([{ path: "111111/copies", method: "POST", params: { deep_copy: true, status_option: "PAUSED" } }]);
  });
});

describe("resumoMassa", () => {
  it("conta acertos e falhas", () => {
    expect(resumoMassa([{ id: "1", ok: true }, { id: "2", ok: false, erro: "x" }, { id: "3", ok: true }])).toEqual({ ok: 2, falhas: 1 });
  });
});
