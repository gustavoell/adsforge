// Pure Campaigns rules (no network): period, result metric, budget, rejection.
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

// main action per objective; the first one present in `actions` wins
const MAIN_ACTION: Record<string, string[]> = {
  OUTCOME_SALES: ["omni_purchase", "purchase"],
  OUTCOME_LEADS: ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"],
  OUTCOME_TRAFFIC: ["link_click"],
  OUTCOME_ENGAGEMENT: ["post_engagement"],
  OUTCOME_APP_PROMOTION: ["mobile_app_install"],
};
// null = no known result metric (e.g. awareness)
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
// typed value -> currency minor units; refuses if the object uses the other budget type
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

// ad_review_feedback: { global: { "Reason": "Explanation" }, ... }
export function reviewReasons(fb: unknown): string[] {
  if (!fb || typeof fb !== "object") return [];
  return Object.values(fb as Record<string, unknown>).flatMap((g) =>
    g && typeof g === "object" ? Object.entries(g as Record<string, unknown>).map(([k, v]) => (typeof v === "string" && v ? `${k}: ${v}` : k)) : typeof g === "string" ? [g] : []);
}

// AdsForge-created ads that aren't rejected / total queried (null without a sample)
export function approvalRate(statuses: string[]): number | null {
  return statuses.length ? Math.round((statuses.filter((s) => s !== "DISAPPROVED").length / statuses.length) * 100) : null;
}

// effective_status values accepted per level in the list (Meta rejects values from another level)
const BASE = ["ACTIVE", "PAUSED", "IN_PROCESS", "WITH_ISSUES"];
const EFFECTIVE_BY_LEVEL = {
  campaign: BASE,
  adset: [...BASE, "CAMPAIGN_PAUSED"],
  ad: [...BASE, "CAMPAIGN_PAUSED", "ADSET_PAUSED", "DISAPPROVED", "PENDING_REVIEW", "PREAPPROVED", "PENDING_BILLING_INFO"],
} as const;
export const effectiveFilter = (level: "campaign" | "adset" | "ad"): string[] => [...EFFECTIVE_BY_LEVEL[level]];

// synchronous duplication only handles a few children
export const MAX_COPY_CHILDREN = 3;
export const copyBlock = (...totals: unknown[]): string | null =>
  // fail closed: a missing or non-numeric count also refuses
  totals.some((t) => typeof t !== "number" || !Number.isFinite(t)) || totals.reduce<number>((s, t) => s + (t as number), 0) > MAX_COPY_CHILDREN
    ? "Esta campanha tem muitos conjuntos/anúncios para duplicar de uma vez. A duplicação em massa chega na próxima fase; por enquanto use o Gerenciador da Meta." : null;

// field that only exists on the right node type (Meta errors if the node lacks it); here it checks it came filled in
export const LEVEL_FIELD = { campaign: "objective", adset: "optimization_goal", ad: "adset_id" } as const;
export const levelMatches = (level: "campaign" | "adset" | "ad", obj: Record<string, unknown>): boolean => {
  const v = obj[LEVEL_FIELD[level]];
  return (typeof v === "string" && v.length > 0) || (level !== "campaign" && typeof v === "number");
};
