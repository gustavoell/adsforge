// Pure rules for bulk editing in Campaigns (used by the action and the table).
import { budgetUpdate, type BudgetKind } from "@/lib/meta/manage";
import { toMinorUnits } from "@/lib/meta/money";

export const BULK_MAX = 100;
export type BulkActionKind = "pausar" | "ativar" | "orcamento" | "duplicar" | "excluir";
export type BudgetAdjustment = { mode: "valor"; value: number } | { mode: "percentual"; percent: number };
export type ItemResult = { id: string; ok: boolean; error?: string };

// new budget in minor units, of the same kind (daily/lifetime) the object already uses;
// the percentage starts from the current value on Meta and never goes below 1 currency unit (the individual edit's minimum)
export function newBudget(
  obj: { daily_budget?: string; lifetime_budget?: string }, adjustment: BudgetAdjustment, currency: string | null,
): { ok: true; field: string; minor: number } | { ok: false; error: string } {
  const kind: BudgetKind | null = Number(obj.daily_budget ?? 0) > 0 ? "daily" : Number(obj.lifetime_budget ?? 0) > 0 ? "lifetime" : null;
  if (!kind) return { ok: false, error: "Este item não tem orçamento próprio; o orçamento fica no nível acima." };
  if (adjustment.mode === "valor") return budgetUpdate(obj, kind, adjustment.value, currency);
  if (!currency) return { ok: false, error: "Não foi possível descobrir a moeda da conta; o orçamento não foi alterado." };
  const current = Number(obj[`${kind}_budget`]);
  const minor = Math.max(Math.round((current * (100 + adjustment.percent)) / 100), toMinorUnits(1, currency));
  return { ok: true, field: `${kind}_budget`, minor };
}

export function summarizeBulk(results: ItemResult[]): { ok: number; failures: number } {
  const ok = results.filter((r) => r.ok).length;
  return { ok, failures: results.length - ok };
}
