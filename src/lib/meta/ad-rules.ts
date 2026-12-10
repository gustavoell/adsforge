import { z } from "zod";
import { fromMinorUnits, toMinorUnits } from "./money";

// Meta's official automated rules (/act_{id}/adrules_library). Money values go in the account currency's minor
// unit (cents in BRL), as the Ad Rules API Insights filters expect.

export const RULE_PERIODS = {
  TODAY: "Hoje",
  YESTERDAY: "Ontem",
  LAST_3_DAYS: "Últimos 3 dias",
  LAST_7_DAYS: "Últimos 7 dias",
  LAST_14_DAYS: "Últimos 14 dias",
  LAST_30_DAYS: "Últimos 30 dias",
  LIFETIME: "Todo o período",
} as const;
export type RulePeriod = keyof typeof RULE_PERIODS;

export const RULE_TEMPLATES = {
  cpa_alto: "Pausar se o custo por resultado passar de um limite",
  gasto_sem_resultado: "Pausar se gastar sem resultados",
  escalar_orcamento: "Aumentar o orçamento de conjuntos com bom custo por resultado",
  notificar_reprovados: "Notificar anúncios reprovados",
} as const;
export type RuleTemplate = keyof typeof RULE_TEMPLATES;

const ruleName = z.string().trim().min(1, "Dê um nome à regra.").max(100, "Nome muito longo (máx. 100 caracteres).");
const amountSchema = (msg: string) => z.number({ error: msg }).positive(msg).max(10_000_000, "Valor alto demais.");
const ruleLevel = z.enum(["AD", "ADSET"], { error: "Nível inválido." });
const rulePeriod = z.enum(Object.keys(RULE_PERIODS) as [RulePeriod, ...RulePeriod[]], { error: "Período inválido." });

export const ruleSchema = z.discriminatedUnion("modelo", [
  z.object({ modelo: z.literal("cpa_alto"), nome: ruleName, nivel: ruleLevel, periodo: rulePeriod, cpaMax: amountSchema("Informe o custo por resultado máximo."), gastoMin: amountSchema("Informe o gasto mínimo.") }),
  z.object({ modelo: z.literal("gasto_sem_resultado"), nome: ruleName, nivel: ruleLevel, periodo: rulePeriod, gastoMax: amountSchema("Informe o gasto máximo sem resultado.") }),
  z.object({
    modelo: z.literal("escalar_orcamento"), nome: ruleName, periodo: rulePeriod,
    percentual: z.number({ error: "Informe o percentual." }).int("Use um percentual inteiro.").min(1, "Percentual entre 1 e 100.").max(100, "Percentual entre 1 e 100."),
    teto: amountSchema("Informe o teto do orçamento diário."),
    cpaMax: amountSchema("Informe o custo por resultado máximo."),
  }),
  z.object({ modelo: z.literal("notificar_reprovados"), nome: ruleName }),
], { error: "Modelo de regra inválido." });
export type RuleInput = z.infer<typeof ruleSchema>;

// value typed in pt-BR format: "1.000,50" and "1.000" are a thousand; "10,5" and "10.5" are ten and a half
export function parseAmount(s: string): number {
  const t = s.trim().replace(/^R\$\s*/, "");
  if (t === "") return Number.NaN;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  return Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t);
}

type RuleFilter = { field: string; value: unknown; operator: string };
export type RuleSpec = {
  name: string;
  evaluation_spec: { evaluation_type: "SCHEDULE"; filters: RuleFilter[] };
  execution_spec: { execution_type: string; execution_options?: RuleFilter[] };
  schedule_spec: { schedule_type: "HOURLY" | "DAILY" };
};

const f = (field: string, operator: string, value: unknown): RuleFilter => ({ field, value, operator });

export function buildRule(r: RuleInput, currency: string): RuleSpec {
  const minor = (v: number) => toMinorUnits(v, currency);
  switch (r.modelo) {
    case "cpa_alto":
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", r.nivel), f("time_preset", "EQUAL", r.periodo),
          f("spent", "GREATER_THAN", minor(r.gastoMin)), f("cpa", "GREATER_THAN", minor(r.cpaMax)),
        ] },
        execution_spec: { execution_type: "PAUSE" },
        schedule_spec: { schedule_type: "HOURLY" },
      };
    case "gasto_sem_resultado":
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", r.nivel), f("time_preset", "EQUAL", r.periodo),
          f("spent", "GREATER_THAN", minor(r.gastoMax)), f("results", "LESS_THAN", 1),
        ] },
        execution_spec: { execution_type: "PAUSE" },
        schedule_spec: { schedule_type: "HOURLY" },
      };
    case "escalar_orcamento":
      // active only: a paused ad set with a good CPA in the period would have its budget inflated every day until reactivated;
      // results > 0: without results the CPA is zero and would pass the "less than"; action_frequency 1440 = at most 1 increase per day
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", "ADSET"), f("effective_status", "IN", ["ACTIVE"]), f("time_preset", "EQUAL", r.periodo),
          f("results", "GREATER_THAN", 0), f("cpa", "LESS_THAN", minor(r.cpaMax)),
        ] },
        execution_spec: { execution_type: "CHANGE_BUDGET", execution_options: [
          f("change_spec", "EQUAL", { amount: r.percentual, unit: "PERCENTAGE", limit: minor(r.teto) }),
          f("action_frequency", "EQUAL", 1440),
        ] },
        schedule_spec: { schedule_type: "DAILY" },
      };
    case "notificar_reprovados":
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", "AD"), f("effective_status", "IN", ["DISAPPROVED"]),
        ] },
        execution_spec: { execution_type: "NOTIFICATION" },
        schedule_spec: { schedule_type: "DAILY" },
      };
  }
}

// ---- read: Portuguese summary of any account rule (including those created in Ads Manager) ----

export type MetaRule = {
  id: string;
  name?: string;
  status?: string;
  evaluation_spec?: { evaluation_type?: string; filters?: Partial<RuleFilter>[] };
  execution_spec?: { execution_type?: string; execution_options?: Partial<RuleFilter>[] };
  schedule_spec?: { schedule_type?: string };
  updated_time?: string;
};

export type RuleSummary = { id: string; name: string; active: boolean; status: string; conditions: string; action: string; frequency: string; updatedAt: string | null };

const LEVEL_LABELS: Record<string, string> = { AD: "Anúncios", ADSET: "Conjuntos", CAMPAIGN: "Campanhas" };
const FIELD_LABELS: Record<string, string> = { spent: "gasto", cpa: "custo por resultado", results: "resultados", cpc: "CPC", cpm: "CPM", ctr: "CTR", impressions: "impressões", clicks: "cliques", reach: "alcance", frequency: "frequência", effective_status: "status", daily_budget: "orçamento diário", lifetime_budget: "orçamento total" };
const MONEY_FIELDS = new Set(["spent", "cpa", "cpc", "cpm", "cpp", "cost_per", "daily_budget", "lifetime_budget", "spend_cap", "bid_amount"]);
const STATUS: Record<string, string> = { ACTIVE: "ativo", PAUSED: "pausado", DISAPPROVED: "reprovado", PENDING_REVIEW: "em análise", ADSET_PAUSED: "conjunto pausado", CAMPAIGN_PAUSED: "campanha pausada", ARCHIVED: "arquivado", DELETED: "excluído" };
const OPS: Record<string, string> = { GREATER_THAN: ">", LESS_THAN: "<", EQUAL: "=", NOT_EQUAL: "≠", IN: "em", NOT_IN: "fora de", IN_RANGE: "entre", NOT_IN_RANGE: "fora de" };
const ACTION_LABELS: Record<string, string> = { PAUSE: "Pausar", UNPAUSE: "Ativar", CHANGE_BUDGET: "Alterar orçamento", CHANGE_CAMPAIGN_BUDGET: "Alterar orçamento da campanha", CHANGE_BID: "Alterar lance", NOTIFICATION: "Só notificar", ROTATE: "Rodízio", REBALANCE_BUDGET: "Redistribuir orçamento", PING_ENDPOINT: "Chamar endpoint" };
const FREQUENCY_LABELS: Record<string, string> = { SEMI_HOURLY: "A cada 30 min", HOURLY: "A cada hora", DAILY: "Diária", CUSTOM: "Personalizada" };

function formatMoney(minor: number, currency: string): string {
  const v = fromMinorUnits(minor, currency);
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency }).format(v); } catch { return `${v} ${currency}`; }
}

function valueText(field: string, v: unknown, currency: string): string {
  if (Array.isArray(v)) return v.map((x) => valueText(field, x, currency)).join(", ");
  if (typeof v === "number" && MONEY_FIELDS.has(field)) return formatMoney(v, currency);
  if (field === "effective_status") return STATUS[String(v)] ?? String(v);
  return String(v);
}

export function summarizeRule(r: MetaRule, currency: string): RuleSummary {
  const filters = r.evaluation_spec?.filters ?? [];
  const parts: string[] = [];
  for (const x of filters) {
    if (!x.field) continue;
    if (x.field === "entity_type") parts.unshift(LEVEL_LABELS[String(x.value)] ?? String(x.value));
    else if (x.field === "time_preset") parts.push(RULE_PERIODS[x.value as RulePeriod] ?? String(x.value));
    else parts.push(`${FIELD_LABELS[x.field] ?? x.field} ${OPS[x.operator ?? ""] ?? x.operator ?? ""} ${valueText(x.field, x.value, currency)}`);
  }
  const executionType = r.execution_spec?.execution_type ?? "";
  let action = ACTION_LABELS[executionType] ?? (executionType || "—");
  const change = r.execution_spec?.execution_options?.find((o) => o.field === "change_spec")?.value as { amount?: number; unit?: string; limit?: number } | undefined;
  if (change?.amount !== undefined) {
    const amount = change.unit === "PERCENTAGE" ? `${change.amount > 0 ? "+" : ""}${change.amount}%` : formatMoney(change.amount, currency);
    action += ` ${amount}${typeof change.limit === "number" ? ` (limite ${formatMoney(change.limit, currency)})` : ""}`;
  }
  const scheduleType = r.schedule_spec?.schedule_type ?? "";
  return {
    id: r.id,
    name: r.name || r.id,
    active: r.status === "ENABLED",
    status: r.status ?? "",
    conditions: parts.join(" · ") || "—",
    action: action,
    frequency: FREQUENCY_LABELS[scheduleType] ?? (scheduleType || "—"),
    updatedAt: r.updated_time ?? null,
  };
}
