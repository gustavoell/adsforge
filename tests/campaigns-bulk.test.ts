import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/auth/permissions";
import { newBudget, summarizeBulk } from "@/app/(app)/campanhas/bulk";

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "dono" as Role, allowedAccountIds: new Set<string>() },
  // object returned by Meta on each item's GET (by id)
  objs: {} as Record<string, Record<string, unknown>>,
  calls: [] as { path: string; method: string; params?: Record<string, unknown> }[],
  activities: [] as Record<string, unknown>[],
  authFailure: new Set<string>(),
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
    if (st.authFailure.has(path)) throw new real.MetaError("expired", 190, "auth", "Sessão expirada");
    if (method !== "GET") return { success: true };
    return st.objs[path] ?? { account_id: "999", objective: "OUTCOME_SALES", optimization_goal: "OFFSITE_CONVERSIONS", status: "PAUSED" };
  } };
});

const { bulkAction } = await import("@/app/(app)/campanhas/actions");

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const writes = () => st.calls.filter((c) => c.method !== "GET");

beforeEach(() => {
  st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() };
  st.objs = {};
  st.calls = [];
  st.activities = [];
  st.authFailure = new Set();
});

describe("newBudget", () => {
  it("percentage starts from the current value in cents and rounds", () => {
    expect(newBudget({ daily_budget: "1055" }, { mode: "percentual", percent: 10 }, "BRL")).toEqual({ ok: true, field: "daily_budget", minor: 1161 });
    expect(newBudget({ lifetime_budget: "10000" }, { mode: "percentual", percent: -15 }, "BRL")).toEqual({ ok: true, field: "lifetime_budget", minor: 8500 });
  });
  it("percentage reduction never goes below 1 currency unit", () => {
    expect(newBudget({ daily_budget: "150" }, { mode: "percentual", percent: -90 }, "BRL")).toMatchObject({ minor: 100 });
    expect(newBudget({ daily_budget: "5" }, { mode: "percentual", percent: -90 }, "JPY")).toMatchObject({ minor: 1 });
  });
  it("fixed value keeps the item's budget type", () => {
    expect(newBudget({ daily_budget: "0", lifetime_budget: "5000" }, { mode: "valor", value: 80 }, "BRL")).toEqual({ ok: true, field: "lifetime_budget", minor: 8000 });
  });
  it("rejects an item without its own budget or without currency", () => {
    expect(newBudget({}, { mode: "percentual", percent: 10 }, "BRL")).toMatchObject({ ok: false });
    expect(newBudget({ daily_budget: "1000" }, { mode: "percentual", percent: 10 }, null)).toMatchObject({ ok: false });
  });
});

describe("bulkAction", () => {
  it("viewer executes nothing", async () => {
    st.me.role = "visualizador";
    const r = await bulkAction({ action: "pausar", items: [{ accountId: A, id: "111111", level: "campaign" }] });
    expect(r).toEqual({ ok: false, error: "Você não tem permissão para esta ação." });
    expect(st.calls).toEqual([]);
  });

  it("manager: rejects only the items of the account without canAct and processes the rest", async () => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([A]) };
    const r = await bulkAction({ action: "pausar", items: [
      { accountId: B, id: "222222", level: "campaign" },
      { accountId: A, id: "111111", level: "campaign" },
      { accountId: A, id: "111112", level: "campaign" },
    ] });
    expect(r).toEqual({ ok: true, results: [
      { id: "222222", ok: false, error: "Sem permissão nesta conta." },
      { id: "111111", ok: true },
      { id: "111112", ok: true },
    ] });
    expect(writes()).toEqual([
      { path: "111111", method: "POST", params: { status: "PAUSED" } },
      { path: "111112", method: "POST", params: { status: "PAUSED" } },
    ]);
    expect(st.activities.at(-1)).toMatchObject({ action: "campanha.massa", result: "erro", detail: { acao: "pausar", total: 3, ok: 2, falhas: 1 } });
  });

  it("activate requires explicit confirmation", async () => {
    const items = [{ accountId: A, id: "111111", level: "adset" as const }];
    expect(await bulkAction({ action: "ativar", items })).toMatchObject({ ok: false });
    expect(await bulkAction({ action: "ativar", items, confirm: false })).toMatchObject({ ok: false });
    expect(st.calls).toEqual([]);
    expect(await bulkAction({ action: "ativar", items, confirm: true })).toEqual({ ok: true, results: [{ id: "111111", ok: true }] });
    expect(writes()).toEqual([{ path: "111111", method: "POST", params: { status: "ACTIVE" } }]);
  });

  it("limits the batch size", async () => {
    const items = Array.from({ length: 101 }, (_, i) => ({ accountId: A, id: String(100000 + i), level: "ad" as const }));
    expect(await bulkAction({ action: "pausar", items })).toEqual({ ok: false, error: "Selecione no máximo 100 itens por vez." });
    expect(st.calls).toEqual([]);
  });

  it("percentage budget uses the current Meta value and skips items without their own budget", async () => {
    st.objs["111111"] = { account_id: "999", objective: "OUTCOME_SALES", daily_budget: "2000" };
    st.objs["111112"] = { account_id: "999", objective: "OUTCOME_SALES" };
    const r = await bulkAction({ action: "orcamento", budget: { mode: "percentual", percent: 25 }, items: [
      { accountId: A, id: "111111", level: "campaign" },
      { accountId: A, id: "111112", level: "campaign" },
    ] });
    expect(r).toMatchObject({ ok: true, results: [{ id: "111111", ok: true }, { id: "111112", ok: false }] });
    expect(writes()).toEqual([{ path: "111111", method: "POST", params: { daily_budget: 2500 } }]);
  });

  it("budget without adjustment or with zero percent is rejected", async () => {
    const items = [{ accountId: A, id: "111111", level: "campaign" as const }];
    expect(await bulkAction({ action: "orcamento", items })).toMatchObject({ ok: false });
    expect(await bulkAction({ action: "orcamento", items, budget: { mode: "percentual", percent: 0 } })).toMatchObject({ ok: false });
    expect(st.calls).toEqual([]);
  });

  it("expired token stops only the affected account", async () => {
    st.authFailure = new Set(["111111"]);
    const r = await bulkAction({ action: "pausar", items: [
      { accountId: A, id: "111111", level: "campaign" },
      { accountId: A, id: "111112", level: "campaign" },
      { accountId: B, id: "222222", level: "campaign" },
    ] });
    expect(r).toMatchObject({ ok: true, results: [
      { id: "111111", ok: false, error: expect.stringContaining("token") },
      { id: "111112", ok: false, error: expect.stringMatching(/^Não executado: .*token/) },
      { id: "222222", ok: true },
    ] });
    expect(st.calls.map((c) => c.path)).not.toContain("111112");
  });

  it("duplicate applies only to campaigns", async () => {
    st.objs["111111"] = { account_id: "999", objective: "OUTCOME_SALES", adsets: { summary: { total_count: 1 } }, ads: { summary: { total_count: 1 } } };
    const r = await bulkAction({ action: "duplicar", items: [
      { accountId: A, id: "111111", level: "campaign" },
      { accountId: A, id: "333333", level: "adset" },
    ] });
    expect(r).toMatchObject({ ok: true, results: [{ id: "111111", ok: true }, { id: "333333", ok: false }] });
    expect(writes()).toEqual([{ path: "111111/copies", method: "POST", params: { deep_copy: true, status_option: "PAUSED" } }]);
  });
});

describe("summarizeBulk", () => {
  it("counts successes and failures", () => {
    expect(summarizeBulk([{ id: "1", ok: true }, { id: "2", ok: false, error: "x" }, { id: "3", ok: true }])).toEqual({ ok: 2, failures: 1 });
  });
});
