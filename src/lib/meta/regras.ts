import { z } from "zod";
import { fromMinorUnits, toMinorUnits } from "./money";

// Regras automáticas oficiais da Meta (/act_{id}/adrules_library). Valores de dinheiro vão na unidade menor da
// moeda da conta (centavos em BRL), como os filtros de Insights da Ad Rules API esperam.

export const PERIODOS = {
  TODAY: "Hoje",
  YESTERDAY: "Ontem",
  LAST_3_DAYS: "Últimos 3 dias",
  LAST_7_DAYS: "Últimos 7 dias",
  LAST_14_DAYS: "Últimos 14 dias",
  LAST_30_DAYS: "Últimos 30 dias",
  LIFETIME: "Todo o período",
} as const;
export type Periodo = keyof typeof PERIODOS;

export const MODELOS = {
  cpa_alto: "Pausar se o custo por resultado passar de um limite",
  gasto_sem_resultado: "Pausar se gastar sem resultados",
  escalar_orcamento: "Aumentar o orçamento de conjuntos com bom custo por resultado",
  notificar_reprovados: "Notificar anúncios reprovados",
} as const;
export type Modelo = keyof typeof MODELOS;

const nome = z.string().trim().min(1, "Dê um nome à regra.").max(100, "Nome muito longo (máx. 100 caracteres).");
const valor = (msg: string) => z.number({ error: msg }).positive(msg).max(10_000_000, "Valor alto demais.");
const nivel = z.enum(["AD", "ADSET"], { error: "Nível inválido." });
const periodo = z.enum(Object.keys(PERIODOS) as [Periodo, ...Periodo[]], { error: "Período inválido." });

export const regraSchema = z.discriminatedUnion("modelo", [
  z.object({ modelo: z.literal("cpa_alto"), nome, nivel, periodo, cpaMax: valor("Informe o custo por resultado máximo."), gastoMin: valor("Informe o gasto mínimo.") }),
  z.object({ modelo: z.literal("gasto_sem_resultado"), nome, nivel, periodo, gastoMax: valor("Informe o gasto máximo sem resultado.") }),
  z.object({
    modelo: z.literal("escalar_orcamento"), nome, periodo,
    percentual: z.number({ error: "Informe o percentual." }).int("Use um percentual inteiro.").min(1, "Percentual entre 1 e 100.").max(100, "Percentual entre 1 e 100."),
    teto: valor("Informe o teto do orçamento diário."),
    cpaMax: valor("Informe o custo por resultado máximo."),
  }),
  z.object({ modelo: z.literal("notificar_reprovados"), nome }),
], { error: "Modelo de regra inválido." });
export type RegraInput = z.infer<typeof regraSchema>;

// valor digitado no formato pt-BR: "1.000,50" e "1.000" são mil; "10,5" e "10.5" são dez e meio
export function lerValor(s: string): number {
  const t = s.trim().replace(/^R\$\s*/, "");
  if (t === "") return Number.NaN;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  return Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t);
}

type Filtro = { field: string; value: unknown; operator: string };
export type RegraSpec = {
  name: string;
  evaluation_spec: { evaluation_type: "SCHEDULE"; filters: Filtro[] };
  execution_spec: { execution_type: string; execution_options?: Filtro[] };
  schedule_spec: { schedule_type: "HOURLY" | "DAILY" };
};

const f = (field: string, operator: string, value: unknown): Filtro => ({ field, value, operator });

export function montarRegra(r: RegraInput, moeda: string): RegraSpec {
  const menor = (v: number) => toMinorUnits(v, moeda);
  switch (r.modelo) {
    case "cpa_alto":
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", r.nivel), f("time_preset", "EQUAL", r.periodo),
          f("spent", "GREATER_THAN", menor(r.gastoMin)), f("cpa", "GREATER_THAN", menor(r.cpaMax)),
        ] },
        execution_spec: { execution_type: "PAUSE" },
        schedule_spec: { schedule_type: "HOURLY" },
      };
    case "gasto_sem_resultado":
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", r.nivel), f("time_preset", "EQUAL", r.periodo),
          f("spent", "GREATER_THAN", menor(r.gastoMax)), f("results", "LESS_THAN", 1),
        ] },
        execution_spec: { execution_type: "PAUSE" },
        schedule_spec: { schedule_type: "HOURLY" },
      };
    case "escalar_orcamento":
      // só ativos: conjunto pausado com bom CPA no período teria o orçamento inflado todo dia até ser reativado;
      // results > 0: sem resultado o CPA fica zerado e passaria no "menor que"; action_frequency 1440 = no máximo 1 aumento por dia
      return {
        name: r.nome,
        evaluation_spec: { evaluation_type: "SCHEDULE", filters: [
          f("entity_type", "EQUAL", "ADSET"), f("effective_status", "IN", ["ACTIVE"]), f("time_preset", "EQUAL", r.periodo),
          f("results", "GREATER_THAN", 0), f("cpa", "LESS_THAN", menor(r.cpaMax)),
        ] },
        execution_spec: { execution_type: "CHANGE_BUDGET", execution_options: [
          f("change_spec", "EQUAL", { amount: r.percentual, unit: "PERCENTAGE", limit: menor(r.teto) }),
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

// ---- leitura: resumo em português de qualquer regra da conta (inclusive as criadas no Gerenciador) ----

export type RegraMeta = {
  id: string;
  name?: string;
  status?: string;
  evaluation_spec?: { evaluation_type?: string; filters?: Partial<Filtro>[] };
  execution_spec?: { execution_type?: string; execution_options?: Partial<Filtro>[] };
  schedule_spec?: { schedule_type?: string };
  updated_time?: string;
};

export type RegraResumo = { id: string; nome: string; ativa: boolean; status: string; condicoes: string; acao: string; frequencia: string; atualizada: string | null };

const NIVEIS: Record<string, string> = { AD: "Anúncios", ADSET: "Conjuntos", CAMPAIGN: "Campanhas" };
const CAMPOS: Record<string, string> = { spent: "gasto", cpa: "custo por resultado", results: "resultados", cpc: "CPC", cpm: "CPM", ctr: "CTR", impressions: "impressões", clicks: "cliques", reach: "alcance", frequency: "frequência", effective_status: "status", daily_budget: "orçamento diário", lifetime_budget: "orçamento total" };
const DINHEIRO = new Set(["spent", "cpa", "cpc", "cpm", "cpp", "cost_per", "daily_budget", "lifetime_budget", "spend_cap", "bid_amount"]);
const STATUS: Record<string, string> = { ACTIVE: "ativo", PAUSED: "pausado", DISAPPROVED: "reprovado", PENDING_REVIEW: "em análise", ADSET_PAUSED: "conjunto pausado", CAMPAIGN_PAUSED: "campanha pausada", ARCHIVED: "arquivado", DELETED: "excluído" };
const OPS: Record<string, string> = { GREATER_THAN: ">", LESS_THAN: "<", EQUAL: "=", NOT_EQUAL: "≠", IN: "em", NOT_IN: "fora de", IN_RANGE: "entre", NOT_IN_RANGE: "fora de" };
const ACOES: Record<string, string> = { PAUSE: "Pausar", UNPAUSE: "Ativar", CHANGE_BUDGET: "Alterar orçamento", CHANGE_CAMPAIGN_BUDGET: "Alterar orçamento da campanha", CHANGE_BID: "Alterar lance", NOTIFICATION: "Só notificar", ROTATE: "Rodízio", REBALANCE_BUDGET: "Redistribuir orçamento", PING_ENDPOINT: "Chamar endpoint" };
const FREQ: Record<string, string> = { SEMI_HOURLY: "A cada 30 min", HOURLY: "A cada hora", DAILY: "Diária", CUSTOM: "Personalizada" };

function dinheiro(minor: number, moeda: string): string {
  const v = fromMinorUnits(minor, moeda);
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda }).format(v); } catch { return `${v} ${moeda}`; }
}

function valorTexto(field: string, v: unknown, moeda: string): string {
  if (Array.isArray(v)) return v.map((x) => valorTexto(field, x, moeda)).join(", ");
  if (typeof v === "number" && DINHEIRO.has(field)) return dinheiro(v, moeda);
  if (field === "effective_status") return STATUS[String(v)] ?? String(v);
  return String(v);
}

export function resumirRegra(r: RegraMeta, moeda: string): RegraResumo {
  const filtros = r.evaluation_spec?.filters ?? [];
  const partes: string[] = [];
  for (const x of filtros) {
    if (!x.field) continue;
    if (x.field === "entity_type") partes.unshift(NIVEIS[String(x.value)] ?? String(x.value));
    else if (x.field === "time_preset") partes.push(PERIODOS[x.value as Periodo] ?? String(x.value));
    else partes.push(`${CAMPOS[x.field] ?? x.field} ${OPS[x.operator ?? ""] ?? x.operator ?? ""} ${valorTexto(x.field, x.value, moeda)}`);
  }
  const tipo = r.execution_spec?.execution_type ?? "";
  let acao = ACOES[tipo] ?? (tipo || "—");
  const change = r.execution_spec?.execution_options?.find((o) => o.field === "change_spec")?.value as { amount?: number; unit?: string; limit?: number } | undefined;
  if (change?.amount !== undefined) {
    const qto = change.unit === "PERCENTAGE" ? `${change.amount > 0 ? "+" : ""}${change.amount}%` : dinheiro(change.amount, moeda);
    acao += ` ${qto}${typeof change.limit === "number" ? ` (limite ${dinheiro(change.limit, moeda)})` : ""}`;
  }
  const tipoFreq = r.schedule_spec?.schedule_type ?? "";
  return {
    id: r.id,
    nome: r.name || r.id,
    ativa: r.status === "ENABLED",
    status: r.status ?? "",
    condicoes: partes.join(" · ") || "—",
    acao,
    frequencia: FREQ[tipoFreq] ?? (tipoFreq || "—"),
    atualizada: r.updated_time ?? null,
  };
}
