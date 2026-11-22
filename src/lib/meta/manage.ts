// Regras puras de Campanhas (sem rede): período, métrica de resultado, orçamento, reprovação.
import { toMinorUnits } from "./money";

export const PERIODS = {
  hoje: { label: "Hoje", preset: "today" },
  ontem: { label: "Ontem", preset: "yesterday" },
  "7d": { label: "7 dias", preset: "last_7d" },
  "14d": { label: "14 dias", preset: "last_14d" },
  "30d": { label: "30 dias", preset: "last_30d" },
  mes: { label: "Este mês", preset: "this_month" },
} as const;
export type Period = keyof typeof PERIODS;
export const periodPreset = (p: string): string => (PERIODS[(p in PERIODS ? p : "7d") as Period]).preset;

// ação principal por objetivo; a primeira presente em `actions` vence
const MAIN_ACTION: Record<string, string[]> = {
  OUTCOME_SALES: ["omni_purchase", "purchase"],
  OUTCOME_LEADS: ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"],
  OUTCOME_TRAFFIC: ["link_click"],
  OUTCOME_ENGAGEMENT: ["post_engagement"],
  OUTCOME_APP_PROMOTION: ["mobile_app_install"],
};
// null = sem métrica de resultado conhecida (ex.: reconhecimento)
export function resultsOf(objective: string | undefined, actions: { action_type: string; value: string }[] | undefined): number | null {
  const wanted = MAIN_ACTION[objective ?? ""];
  if (!wanted) return null;
  for (const t of wanted) {
    const a = actions?.find((x) => x.action_type === t);
    if (a) return Number(a.value) || 0;
  }
  return 0;
}

export type BudgetKind = "daily" | "lifetime";
// valor digitado -> unidades menores da moeda; recusa se o objeto usa o outro tipo de orçamento
export function budgetUpdate(obj: { daily_budget?: string; lifetime_budget?: string }, kind: BudgetKind, amount: number, currency: string | null): { ok: true; field: string; minor: number } | { ok: false; error: string } {
  const has = (k: BudgetKind) => Number(obj[`${k}_budget`] ?? 0) > 0;
  if (!has("daily") && !has("lifetime")) return { ok: false, error: "Este item não tem orçamento próprio; o orçamento fica no nível acima." };
  if (!has(kind)) return { ok: false, error: kind === "daily" ? "Este item usa orçamento vitalício, não diário." : "Este item usa orçamento diário, não vitalício." };
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Informe um valor maior que zero." };
  if (!currency) return { ok: false, error: "Não foi possível descobrir a moeda da conta; o orçamento não foi alterado." };
  const minor = toMinorUnits(amount, currency);
  if (minor < 1) return { ok: false, error: "Valor pequeno demais." };
  return { ok: true, field: `${kind}_budget`, minor };
}

// ad_review_feedback: { global: { "Motivo": "Explicação" }, ... }
export function reviewReasons(fb: unknown): string[] {
  if (!fb || typeof fb !== "object") return [];
  return Object.values(fb as Record<string, unknown>).flatMap((g) =>
    g && typeof g === "object" ? Object.entries(g as Record<string, unknown>).map(([k, v]) => (typeof v === "string" && v ? `${k}: ${v}` : k)) : typeof g === "string" ? [g] : []);
}

// anúncios criados pelo AdsForge que não estão reprovados / total consultado (null sem amostra)
export function approvalRate(statuses: string[]): number | null {
  return statuses.length ? Math.round((statuses.filter((s) => s !== "DISAPPROVED").length / statuses.length) * 100) : null;
}

// effective_status aceitos por nível na lista (a Meta recusa valores de outro nível)
const BASE = ["ACTIVE", "PAUSED", "IN_PROCESS", "WITH_ISSUES"];
const EFFECTIVE_BY_LEVEL = {
  campaign: BASE,
  adset: [...BASE, "CAMPAIGN_PAUSED"],
  ad: [...BASE, "CAMPAIGN_PAUSED", "ADSET_PAUSED", "DISAPPROVED", "PENDING_REVIEW", "PREAPPROVED", "PENDING_BILLING_INFO"],
} as const;
export const effectiveFilter = (level: "campaign" | "adset" | "ad"): string[] => [...EFFECTIVE_BY_LEVEL[level]];

// duplicação síncrona só aguenta poucos filhos
export const MAX_COPY_CHILDREN = 3;
export const copyBlock = (...totals: unknown[]): string | null =>
  // falha fechada: contagem ausente ou não numérica também recusa
  totals.some((t) => typeof t !== "number" || !Number.isFinite(t)) || totals.reduce<number>((s, t) => s + (t as number), 0) > MAX_COPY_CHILDREN
    ? "Esta campanha tem muitos conjuntos/anúncios para duplicar de uma vez. A duplicação em massa chega na próxima fase; por enquanto use o Gerenciador da Meta." : null;

// campo que só existe no tipo certo de nó (a Meta erra se o nó não o tem); aqui confere que veio preenchido
export const LEVEL_FIELD = { campaign: "objective", adset: "optimization_goal", ad: "adset_id" } as const;
export const levelMatches = (level: "campaign" | "adset" | "ad", obj: Record<string, unknown>): boolean => {
  const v = obj[LEVEL_FIELD[level]];
  return (typeof v === "string" && v.length > 0) || (level !== "campaign" && typeof v === "number");
};
