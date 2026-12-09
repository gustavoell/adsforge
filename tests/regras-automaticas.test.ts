import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { lerValor, montarRegra, regraSchema, resumirRegra, type RegraInput } from "@/lib/meta/regras";

const CONTA = "31000000-0000-4000-8000-000000000001";
const OUTRA = "31000000-0000-4000-8000-000000000002";

describe("modelos de regra (spec enviado à Meta)", () => {
  it("CPA alto: pausa pelo custo por resultado depois de um gasto mínimo, em centavos", () => {
    expect(montarRegra({ modelo: "cpa_alto", nome: "CPA", nivel: "AD", periodo: "LAST_7_DAYS", cpaMax: 25.5, gastoMin: 50 }, "BRL")).toEqual({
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

  it("gasto sem resultado: pausa quando gasta acima do limite com menos de 1 resultado", () => {
    expect(montarRegra({ modelo: "gasto_sem_resultado", nome: "Sem venda", nivel: "ADSET", periodo: "TODAY", gastoMax: 30 }, "BRL")).toEqual({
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

  it("escalar orçamento: só conjuntos ativos, com resultado e CPA abaixo do alvo, +N% até o teto, no máximo 1x por dia", () => {
    expect(montarRegra({ modelo: "escalar_orcamento", nome: "Escalar", periodo: "LAST_3_DAYS", percentual: 20, teto: 500, cpaMax: 10 }, "BRL")).toEqual({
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

  it("notificar reprovados: só NOTIFICATION sobre anúncios DISAPPROVED, sem pausar, reenviar ou trocar nada", () => {
    const s = montarRegra({ modelo: "notificar_reprovados", nome: "Reprovados" }, "BRL");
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

  it("moeda sem casas decimais vai sem multiplicar por 100", () => {
    const s = montarRegra({ modelo: "gasto_sem_resultado", nome: "x", nivel: "AD", periodo: "TODAY", gastoMax: 3000 }, "JPY");
    expect(s.evaluation_spec.filters[2]).toEqual({ field: "spent", value: 3000, operator: "GREATER_THAN" });
  });
});

describe("valores digitados em pt-BR", () => {
  it.each([
    ["1.000", 1000], ["1.000,50", 1000.5], ["10,5", 10.5], ["10.5", 10.5], ["R$ 2.500", 2500], ["25", 25], [" 0,99 ", 0.99],
  ])("%s → %d", (txt, n) => expect(lerValor(txt)).toBe(n));
  it("vazio e texto viram NaN (o zod recusa)", () => {
    expect(lerValor("")).toBeNaN();
    expect(lerValor("abc")).toBeNaN();
  });
});

describe("validação do formulário de regra", () => {
  const ok: RegraInput = { modelo: "escalar_orcamento", nome: " Escalar ", periodo: "LAST_7_DAYS", percentual: 20, teto: 500, cpaMax: 10 };

  it("aceita dados válidos e apara o nome", () => {
    const p = regraSchema.safeParse(ok);
    expect(p.success && p.data.nome).toBe("Escalar");
  });

  it.each([
    ["percentual acima de 100", { ...ok, percentual: 150 }, "Percentual entre 1 e 100."],
    ["percentual fracionado", { ...ok, percentual: 10.5 }, "Use um percentual inteiro."],
    ["teto zero", { ...ok, teto: 0 }, "Informe o teto do orçamento diário."],
    ["valor vazio (NaN)", { ...ok, cpaMax: Number.NaN }, "Informe o custo por resultado máximo."],
    ["nome vazio", { ...ok, nome: "  " }, "Dê um nome à regra."],
    ["período desconhecido", { ...ok, periodo: "LAST_90_DAYS" }, "Período inválido."],
    ["CPA negativo", { modelo: "cpa_alto", nome: "x", nivel: "AD", periodo: "TODAY", cpaMax: -1, gastoMin: 10 }, "Informe o custo por resultado máximo."],
    ["nível campanha", { modelo: "cpa_alto", nome: "x", nivel: "CAMPAIGN", periodo: "TODAY", cpaMax: 1, gastoMin: 10 }, "Nível inválido."],
  ])("recusa %s", (_n, input, msg) => {
    const p = regraSchema.safeParse(input);
    expect(p.success).toBe(false);
    expect(p.error?.issues[0]?.message).toBe(msg);
  });

  it("recusa modelos fora da lista (ex.: reenvio automático)", () => {
    expect(regraSchema.safeParse({ modelo: "reenviar_reprovados", nome: "x" }).success).toBe(false);
  });
});

describe("resumo das regras lidas da Meta", () => {
  it("traduz condições, ação com limite e frequência, com dinheiro na moeda da conta", () => {
    const spec = montarRegra({ modelo: "escalar_orcamento", nome: "Escalar", periodo: "LAST_3_DAYS", percentual: 20, teto: 500, cpaMax: 10 }, "BRL");
    const r = resumirRegra({ id: "123456", status: "ENABLED", updated_time: "2026-12-01T10:00:00+0000", ...spec }, "BRL");
    expect(r).toEqual({
      id: "123456", nome: "Escalar", ativa: true, status: "ENABLED",
      condicoes: "Conjuntos · status em ativo · Últimos 3 dias · resultados > 0 · custo por resultado < R$ 10,00",
      acao: "Alterar orçamento +20% (limite R$ 500,00)",
      frequencia: "Diária",
      atualizada: "2026-12-01T10:00:00+0000",
    });
  });

  it("regra criada no Gerenciador com campos desconhecidos não quebra", () => {
    const r = resumirRegra({ id: "9", status: "DISABLED", evaluation_spec: { filters: [{ field: "video_p25_watched_actions", operator: "LESS_THAN", value: 5 }] }, execution_spec: { execution_type: "ROTATE" } }, "USD");
    expect(resumirRegra({ id: "8", ...montarRegra({ modelo: "notificar_reprovados", nome: "R" }, "BRL") }, "BRL").condicoes).toBe("Anúncios · status em reprovado");
    expect(r).toMatchObject({ nome: "9", ativa: false, condicoes: "video_p25_watched_actions < 5", acao: "Rodízio", frequencia: "—" });
  });
});

// ---- server actions ----

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "dono" as "dono" | "gestor" | "visualizador", allowedAccountIds: new Set<string>() },
  token: null as unknown,
  chamadas: [] as { path: string; token: string; opts: Record<string, unknown> }[],
  respostas: {} as Record<string, unknown>,
  falhaToken: {} as Record<string, Error>,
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
    st.chamadas.push({ path, token, opts });
    const f = st.falhaToken[token];
    if (f) throw f;
    return st.respostas[`${(opts.method as string) ?? "GET"} ${path}`] ?? {};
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

const { listarRegras, criarRegra, alterarStatusRegra, excluirRegra } = await import("@/app/(app)/configuracoes/automacao/actions");

const REGRA: RegraInput = { modelo: "notificar_reprovados", nome: "Reprovados" };

describe("ações de Regras automáticas", () => {
  beforeEach(() => {
    st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() };
    st.token = { token: "TOKEN1", appSecret: "S1", fb: "act_777", currency: "BRL", proxy: PROXY, candidates: [app(1), app(2)] };
    st.chamadas = []; st.logs = []; st.falhaToken = {};
    st.respostas = {
      "POST act_777/adrules_library": { id: "555001" },
      "GET 555001": { account_id: "777" },
      "GET act_777/adrules_library": { data: [
        { id: "555001", status: "ENABLED", ...montarRegra(REGRA, "BRL") },
        { id: "555002", name: "Velha", status: "DELETED" },
      ] },
    };
  });

  it("visualizador não cria, não liga/desliga e não exclui, nem chega a chamar a Meta", async () => {
    st.me = { userId: "U1", role: "visualizador", allowedAccountIds: new Set([CONTA]) };
    const erro = { ok: false, error: "Você não tem permissão para esta ação." };
    expect(await criarRegra({ accountId: CONTA, ativar: true, regra: REGRA })).toEqual(erro);
    expect(await alterarStatusRegra(CONTA, "555001", false)).toEqual(erro);
    expect(await excluirRegra(CONTA, "555001")).toEqual(erro);
    expect(st.chamadas).toEqual([]);
    expect(st.logs).toEqual([]);
  });

  it("gestor sem a conta liberada (canAct falso) não altera regras", async () => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([OUTRA]) };
    const erro = { ok: false, error: "Sem permissão nesta conta." };
    expect(await criarRegra({ accountId: CONTA, ativar: false, regra: REGRA })).toEqual(erro);
    expect(await alterarStatusRegra(CONTA, "555001", true)).toEqual(erro);
    expect(await excluirRegra(CONTA, "555001")).toEqual(erro);
    expect(await listarRegras(CONTA)).toEqual(erro);
    expect(st.chamadas).toEqual([]);
  });

  it("visualizador com a conta liberada pode listar; DELETED fica de fora e a leitura sai pelo proxy", async () => {
    st.me = { userId: "U1", role: "visualizador", allowedAccountIds: new Set([CONTA]) };
    const r = await listarRegras(CONTA);
    expect(r.ok && r.regras.map((x) => [x.id, x.acao, x.ativa])).toEqual([["555001", "Só notificar", true]]);
    expect(st.chamadas).toHaveLength(1);
    expect(st.chamadas[0]).toMatchObject({ path: "act_777/adrules_library", token: "TOKEN1", opts: { proxy: PROXY, appSecret: "S1" } });
  });

  it("cria a regra desativada por padrão em act_{id}/adrules_library, pelo proxy da conexão, e registra no log", async () => {
    st.me = { userId: "U1", role: "gestor", allowedAccountIds: new Set([CONTA]) };
    const r = await criarRegra({ accountId: CONTA, ativar: false, regra: REGRA });
    expect(r).toEqual({ ok: true, id: "555001" });
    expect(st.chamadas).toHaveLength(1);
    expect(st.chamadas[0]).toMatchObject({
      path: "act_777/adrules_library",
      opts: { method: "POST", proxy: PROXY, params: { ...montarRegra(REGRA, "BRL"), status: "DISABLED" } },
    });
    expect(st.logs).toEqual([{ action: "regra.criar", targetType: "ad_rule", targetId: "555001", result: "ok", detail: { accountId: CONTA, modelo: "notificar_reprovados", ativa: false } }]);
  });

  it("dados inválidos não chegam à Meta", async () => {
    const r = await criarRegra({ accountId: CONTA, ativar: true, regra: { modelo: "cpa_alto", nome: "x", nivel: "AD", periodo: "TODAY", cpaMax: 0, gastoMin: 1 } });
    expect(r).toEqual({ ok: false, error: "Informe o custo por resultado máximo." });
    expect(st.chamadas).toEqual([]);
  });

  it("limite de chamadas no app 1 passa para o app 2 (mesmo proxy)", async () => {
    st.falhaToken.TOKEN1 = new MetaError("Meta 17", 17, "rate_limit", "limite");
    expect(await criarRegra({ accountId: CONTA, ativar: true, regra: REGRA })).toEqual({ ok: true, id: "555001" });
    expect(st.chamadas.map((c) => [c.token, c.opts.proxy])).toEqual([["TOKEN1", PROXY], ["TOKEN2", PROXY]]);
    expect(st.chamadas[1].opts.params).toMatchObject({ status: "ENABLED" });
  });

  it("liga/desliga só depois de conferir que a regra é da conta", async () => {
    expect(await alterarStatusRegra(CONTA, "555001", false)).toEqual({ ok: true });
    expect(st.chamadas.map((c) => [c.opts.method ?? "GET", c.path, c.opts.proxy])).toEqual([["GET", "555001", PROXY], ["POST", "555001", PROXY]]);
    expect(st.chamadas[1].opts.params).toEqual({ status: "DISABLED" });
    expect(st.logs[0]).toMatchObject({ action: "regra.status", targetId: "555001", result: "ok", detail: { accountId: CONTA, status: "DISABLED" } });
  });

  it("regra de outra conta não é alterada nem excluída", async () => {
    st.respostas["GET 555001"] = { account_id: "888" };
    const erro = { ok: false, error: "Esta regra não pertence à conta selecionada." };
    expect(await alterarStatusRegra(CONTA, "555001", true)).toEqual(erro);
    expect(await excluirRegra(CONTA, "555001")).toEqual(erro);
    expect(st.chamadas.every((c) => (c.opts.method ?? "GET") === "GET")).toBe(true);
    expect(st.logs.map((l) => l.result)).toEqual(["erro", "erro"]);
  });

  it("exclui com DELETE pelo proxy", async () => {
    expect(await excluirRegra(CONTA, "555001")).toEqual({ ok: true });
    expect(st.chamadas[1]).toMatchObject({ path: "555001", opts: { method: "DELETE", proxy: PROXY } });
    expect(st.logs[0]).toMatchObject({ action: "regra.excluir", result: "ok" });
  });

  it("id de regra fora do formato não chama a Meta", async () => {
    expect(await excluirRegra(CONTA, "../act_777")).toEqual({ ok: false, error: "Regra inválida." });
    expect(st.chamadas).toEqual([]);
  });
});

describe("tela de Regras automáticas", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { RegrasView } = await import("@/app/(app)/configuracoes/automacao/regras-view");
  const html = (podeEditar: boolean) => renderToStaticMarkup(createElement(RegrasView, { contas: [{ id: CONTA, nome: "Conta X", moeda: "BRL", podeEditar }] }));

  it("mantém o caminho da correção manual de reprovados, sem opção de reenvio", () => {
    const h = html(true);
    expect(h).toContain(`href="/contas/${CONTA}/rejeitados"`);
    expect(h).not.toMatch(/reenviar automaticamente|trocar a mídia|reaprova/i);
  });

  it("formulário de criação só para quem pode agir na conta", () => {
    expect(html(true)).toContain("Criar regra");
    expect(html(false)).not.toContain("Criar regra");
  });
});
