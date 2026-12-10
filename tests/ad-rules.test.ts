import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { parseAmount, buildRule, ruleSchema, summarizeRule, type RuleInput } from "@/lib/meta/ad-rules";

const ACCOUNT = "31000000-0000-4000-8000-000000000001";
const OTHER = "31000000-0000-4000-8000-000000000002";

describe("rule templates (spec sent to Meta)", () => {
  it("high CPA: pauses on cost per result after a minimum spend, in cents", () => {
    expect(buildRule({ modelo: "cpa_alto", nome: "CPA", nivel: "AD", periodo: "LAST_7_DAYS", cpaMax: 25.5, gastoMin: 50 }, "BRL")).toEqual({
      name: "CPA",
      evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
        { field: "entity_type", value: "AD", operator: "EQUAL" },
        { field: "time_preset", value: "LAST_7_DAYS", operator: "EQUAL" },
        { field: "spent", value: 5000, operator: "GREATER_THAN" },
        { field: "cpa", value: 2550, operator: "GREATER_THAN" },
      ] },
      execution_spec: { execution_type: "PAUSE" },
      schedule_spec: { schedule_type: "HOURLY" },
    });
  });

  it("spend without result: pauses when spend exceeds the limit with fewer than 1 result", () => {
    expect(buildRule({ modelo: "gasto_sem_resultado", nome: "Sem venda", nivel: "ADSET", periodo: "TODAY", gastoMax: 30 }, "BRL")).toEqual({
      name: "Sem venda",
      evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
        { field: "entity_type", value: "ADSET", operator: "EQUAL" },
        { field: "time_preset", value: "TODAY", operator: "EQUAL" },
        { field: "spent", value: 3000, operator: "GREATER_THAN" },
        { field: "results", value: 1, operator: "LESS_THAN" },
      ] },
      execution_spec: { execution_type: "PAUSE" },
      schedule_spec: { schedule_type: "HOURLY" },
    });
  });

  it("scale budget: only active ad sets with results and CPA below target, +N% up to the cap, at most once a day", () => {
    expect(buildRule({ modelo: "escalar_orcamento", nome: "Escalar", periodo: "LAST_3_DAYS", percentual: 20, teto: 500, cpaMax: 10 }, "BRL")).toEqual({
      name: "Escalar",
      evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
        { field: "entity_type", value: "ADSET", operator: "EQUAL" },
        { field: "effective_status", value: ["ACTIVE"], operator: "IN" },
        { field: "time_preset", value: "LAST_3_DAYS", operator: "EQUAL" },
        { field: "results", value: 0, operator: "GREATER_THAN" },
        { field: "cpa", value: 1000, operator: "LESS_THAN" },
      ] },
      execution_spec: { execution_type: "CHANGE_BUDGET", execution_options: [
        { field: "change_spec", value: { amount: 20, unit: "PERCENTAGE", limit: 50000 }, operator: "EQUAL" },
        { field: "action_frequency", value: 1440, operator: "EQUAL" },
      ] },
      schedule_spec: { schedule_type: "DAILY" },
    });
  });

  it("notify rejected: only NOTIFICATION on DISAPPROVED ads, without pausing, resubmitting or swapping anything", () => {
    const s = buildRule({ modelo: "notificar_reprovados", nome: "Reprovados" }, "BRL");
    expect(s).toEqual({
      name: "Reprovados",
      evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
        { field: "entity_type", value: "AD", operator: "EQUAL" },
        { field: "effective_status", value: ["DISAPPROVED"], operator: "IN" },
      ] },
      execution_spec: { execution_type: "NOTIFICATION" },
      schedule_spec: { schedule_type: "DAILY" },
    });
  });

  it("currency without decimal places is sent without multiplying by 100", () => {
    const s = buildRule({ modelo: "gasto_sem_resultado", nome: "x", nivel: "AD", periodo: "TODAY", gastoMax: 3000 }, "JPY");
    expect(s.evaluation_spec.filters[2]).toEqual({ field: "spent", value: 3000, operator: "GREATER_THAN" });
  });
});

describe("values typed in pt-BR", () => {
  it.each([
    ["1.000", 1000], ["1.000,50", 1000.5], ["10,5", 10.5], ["10.5", 10.5], ["R$ 2.500", 2500], ["25", 25], [" 0,99 ", 0.99],
  ])("%s → %d", (txt, n) => expect(parseAmount(txt)).toBe(n));
  it("empty and text become NaN (zod rejects them)", () => {
    expect(parseAmount("")).toBeNaN();
    expect(parseAmount("abc")).toBeNaN();
  });
});

describe("rule form validation", () => {
  const ok: RuleInput = { modelo: "escalar_orcamento", nome: " Escalar ", periodo: "LAST_7_DAYS", percentual: 20, teto: 500, cpaMax: 10 };

  it("accepts valid data and trims the name", () => {
    const p = ruleSchema.safeParse(ok);
    expect(p.success && p.data.nome).toBe("Escalar");
  });

  it.each([
    ["percent above 100", { ...ok, percentual: 150 }, "Percentual entre 1 e 100."],
    ["fractional percent", { ...ok, percentual: 10.5 }, "Use um percentual inteiro."],
    ["zero cap", { ...ok, teto: 0 }, "Informe o teto do orçamento diário."],
    ["empty value (NaN)", { ...ok, cpaMax: Number.NaN }, "Informe o custo por resultado máximo."],
    ["empty name", { ...ok, nome: "  " }, "Dê um nome à regra."],
    ["unknown period", { ...ok, periodo: "LAST_90_DAYS" }, "Período inválido."],
    ["negative CPA", { modelo: "cpa_alto", nome: "x", nivel: "AD", periodo: "TODAY", cpaMax: -1, gastoMin: 10 }, "Informe o custo por resultado máximo."],
    ["campaign level", { modelo: "cpa_alto", nome: "x", nivel: "CAMPAIGN", periodo: "TODAY", cpaMax: 1, gastoMin: 10 }, "Nível inválido."],
  ])("rejects %s", (_n, input, msg) => {
    const p = ruleSchema.safeParse(input);
    expect(p.success).toBe(false);
    expect(p.error?.issues[0]?.message).toBe(msg);
  });

  it("rejects templates outside the list (e.g. automatic resubmission)", () => {
    expect(ruleSchema.safeParse({ modelo: "reenviar_reprovados", nome: "x" }).success).toBe(false);
  });
});

describe("summary of rules read from Meta", () => {
  it("translates conditions, action with limit and frequency, with money in the account currency", () => {
    const spec = buildRule({ modelo: "escalar_orcamento", nome: "Escalar", periodo: "LAST_3_DAYS", percentual: 20, teto: 500, cpaMax: 10 }, "BRL");
    const r = summarizeRule({ id: "123456", status: "ENABLED", updated_time: "2026-12-01T10:00:00+0000", ...spec }, "BRL");
    expect(r).toEqual({
      id: "123456", name: "Escalar", active: true, status: "ENABLED",
      conditions: "Conjuntos · status em ativo · Últimos 3 dias · resultados > 0 · custo por resultado < R$ 10,00",
      action: "Alterar orçamento +20% (limite R$ 500,00)",
      frequency: "Diária",
      updatedAt: "2026-12-01T10:00:00+0000",
    });
  });

  it("rule created in Ads Manager with unknown fields does not break", () => {
    const r = summarizeRule({ id: "9", status: "DISABLED", evaluation_spec: { filters: [{ field: "video_p25_watched_actions", operator: "LESS_THAN", value: 5 }] }, execution_spec: { execution_type: "ROTATE" } }, "USD");
    expect(summarizeRule({ id: "8", ...buildRule({ modelo: "notificar_reprovados", nome: "R" }, "BRL") }, "BRL").conditions).toBe("Anúncios · status em reprovado");
    expect(r).toMatchObject({ name: "9", active: false, conditions: "video_p25_watched_actions < 5", action: "Rodízio", frequency: "—" });
  });
});

// ---- server actions ----

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "dono" as "dono" | "gestor" | "visualizador", allowedAccountIds: new Set<string>() },
  token: null as unknown,
  calls: [] as { path: string; token: string; opts: Record<string, unknown> }[],
  responses: {} as Record<string, unknown>,
  tokenFailures: {} as Record<string, Error>,
  logs: [] as Record<string, unknown>[],
}));
const PROXY = vi.hoisted(() => ({ target: { protocol: "socks5", host: "proxy.exemplo", port: 1080 }, requireRemoteDns: true }));
const app = (n: number) => ({ id: `app${n}`, connectionId: "C1", label: `App ${n}`, appId: `${n}`, token: `TOKEN${n}`, appSecret: `S${n}`, isDefault: n === 1, lastUsedAt: null });

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async (x: Record<string, unknown>) => { st.logs.push(x); } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/meta/account-token", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/account-token")>()),
  accountToken: async () => st.token,
}));
vi.mock("@/lib/meta/connection-apps", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/connection-apps")>()),
  markAppUsed: async () => {},
  markAppFailure: async () => {},
}));
vi.mock("@/lib/meta/client", async (orig) => {
  const real = await orig<typeof import("@/lib/meta/client")>();
  const fake = async (token: string, path: string, opts: Record<string, unknown>) => {
    st.calls.push({ path, token, opts });
    const f = st.tokenFailures[token];
    if (f) throw f;
    return st.responses[`${(opts.method as string) ?? "GET"} ${path}`] ?? {};
  };
  return {
    ...real,
    graph: (token: string, path: string, opts: Record<string, unknown> = {}) => fake(token, path, opts),
    graphPaged: async (token: string, path: string, params: Record<string, unknown>, opts: Record<string, unknown>) => {
      const r = (await fake(token, path, { ...opts, params })) as { data?: unknown[] };
      return r.data ?? [];
    },
  };
});

const { listRulesAction, createRuleAction, setRuleStatusAction, deleteRuleAction } = await import("@/app/(app)/configuracoes/automacao/actions");

const RULE: RuleInput = { modelo: "notificar_reprovados", nome: "Reprovados" };

describe("automatic rules actions", () => {
  beforeEach(() => {
    st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() };
    st.token = { token: "TOKEN1", appSecret: "S1", fb: "act_777", currency: "BRL", proxy: PROXY, candidates: [app(1), app(2)] };
    st.calls = []; st.logs = []; st.tokenFailures = {};
    st.responses = {
      "POST act_777/adrules_library": { id: "555001" },
      "GET 555001": { account_id: "777" },
      "GET act_777/adrules_library": { data: [
        { id: "555001", status: "ENABLED", ...buildRule(RULE, "BRL") },
        { id: "555002", name: "Velha", status: "DELETED" },
      ] },
    };
  });

  it("viewer cannot create, toggle or delete, and never reaches Meta", async () => {
    st.me = { userId: "U1", role: "visualizador", allowedAccountIds: new Set([ACCOUNT]) };
    const err = { ok: false, error: "Você não tem permissão para esta ação." };
    expect(await createRuleAction({ accountId: ACCOUNT, activate: true, rule: RULE })).toEqual(err);
    expect(await setRuleStatusAction(ACCOUNT, "555001", false)).toEqual(err);
    expect(await deleteRuleAction(ACCOUNT, "555001")).toEqual(err);
    expect(st.calls).toEqual([]);
    expect(st.logs).toEqual([]);
  });

  it("manager without access to the account (canAct false) cannot change rules", async () => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([OTHER]) };
    const err = { ok: false, error: "Sem permissão nesta conta." };
    expect(await createRuleAction({ accountId: ACCOUNT, activate: false, rule: RULE })).toEqual(err);
    expect(await setRuleStatusAction(ACCOUNT, "555001", true)).toEqual(err);
    expect(await deleteRuleAction(ACCOUNT, "555001")).toEqual(err);
    expect(await listRulesAction(ACCOUNT)).toEqual(err);
    expect(st.calls).toEqual([]);
  });

  it("viewer with access to the account can list; DELETED is left out and the read goes through the proxy", async () => {
    st.me = { userId: "U1", role: "visualizador", allowedAccountIds: new Set([ACCOUNT]) };
    const r = await listRulesAction(ACCOUNT);
    expect(r.ok && r.rules.map((x) => [x.id, x.action, x.active])).toEqual([["555001", "Só notificar", true]]);
    expect(st.calls).toHaveLength(1);
    expect(st.calls[0]).toMatchObject({ path: "act_777/adrules_library", token: "TOKEN1", opts: { proxy: PROXY, appSecret: "S1" } });
  });

  it("creates the rule disabled by default in act_{id}/adrules_library, through the connection proxy, and logs it", async () => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([ACCOUNT]) };
    const r = await createRuleAction({ accountId: ACCOUNT, activate: false, rule: RULE });
    expect(r).toEqual({ ok: true, id: "555001" });
    expect(st.calls).toHaveLength(1);
    expect(st.calls[0]).toMatchObject({
      path: "act_777/adrules_library",
      opts: { method: "POST", proxy: PROXY, params: { ...buildRule(RULE, "BRL"), status: "DISABLED" } },
    });
    expect(st.logs).toEqual([{ action: "regra.criar", targetType: "ad_rule", targetId: "555001", result: "ok", detail: { accountId: ACCOUNT, modelo: "notificar_reprovados", ativa: false } }]);
  });

  it("invalid data never reaches Meta", async () => {
    const r = await createRuleAction({ accountId: ACCOUNT, activate: true, rule: { modelo: "cpa_alto", nome: "x", nivel: "AD", periodo: "TODAY", cpaMax: 0, gastoMin: 1 } });
    expect(r).toEqual({ ok: false, error: "Informe o custo por resultado máximo." });
    expect(st.calls).toEqual([]);
  });

  it("rate limit on app 1 falls back to app 2 (same proxy)", async () => {
    st.tokenFailures.TOKEN1 = new MetaError("Meta 17", 17, "rate_limit", "limite");
    expect(await createRuleAction({ accountId: ACCOUNT, activate: true, rule: RULE })).toEqual({ ok: true, id: "555001" });
    expect(st.calls.map((c) => [c.token, c.opts.proxy])).toEqual([["TOKEN1", PROXY], ["TOKEN2", PROXY]]);
    expect(st.calls[1].opts.params).toMatchObject({ status: "ENABLED" });
  });

  it("toggles only after checking the rule belongs to the account", async () => {
    expect(await setRuleStatusAction(ACCOUNT, "555001", false)).toEqual({ ok: true });
    expect(st.calls.map((c) => [c.opts.method ?? "GET", c.path, c.opts.proxy])).toEqual([["GET", "555001", PROXY], ["POST", "555001", PROXY]]);
    expect(st.calls[1].opts.params).toEqual({ status: "DISABLED" });
    expect(st.logs[0]).toMatchObject({ action: "regra.status", targetId: "555001", result: "ok", detail: { accountId: ACCOUNT, status: "DISABLED" } });
  });

  it("rule from another account is neither changed nor deleted", async () => {
    st.responses["GET 555001"] = { account_id: "888" };
    const err = { ok: false, error: "Esta regra não pertence à conta selecionada." };
    expect(await setRuleStatusAction(ACCOUNT, "555001", true)).toEqual(err);
    expect(await deleteRuleAction(ACCOUNT, "555001")).toEqual(err);
    expect(st.calls.every((c) => (c.opts.method ?? "GET") === "GET")).toBe(true);
    expect(st.logs.map((l) => l.result)).toEqual(["erro", "erro"]);
  });

  it("deletes with DELETE through the proxy", async () => {
    expect(await deleteRuleAction(ACCOUNT, "555001")).toEqual({ ok: true });
    expect(st.calls[1]).toMatchObject({ path: "555001", opts: { method: "DELETE", proxy: PROXY } });
    expect(st.logs[0]).toMatchObject({ action: "regra.excluir", result: "ok" });
  });

  it("malformed rule id does not call Meta", async () => {
    expect(await deleteRuleAction(ACCOUNT, "../act_777")).toEqual({ ok: false, error: "Regra inválida." });
    expect(st.calls).toEqual([]);
  });
});

describe("automatic rules screen", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { RulesView } = await import("@/app/(app)/configuracoes/automacao/rules-view");
  const html = (canEdit: boolean) => renderToStaticMarkup(createElement(RulesView, { accounts: [{ id: ACCOUNT, name: "Conta X", currency: "BRL", canEdit }] }));

  it("keeps the manual fix path for rejected ads, with no resubmission option", () => {
    const h = html(true);
    expect(h).toContain(`href="/contas/${ACCOUNT}/rejeitados"`);
    expect(h).not.toMatch(/reenviar automaticamente|trocar a mídia|reaprova/i);
  });

  it("creation form only for those who can act on the account", () => {
    expect(html(true)).toContain("Criar regra");
    expect(html(false)).not.toContain("Criar regra");
  });
});
