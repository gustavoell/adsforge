// Regras puras da edição em massa de Campanhas (usadas pela action e pela tabela).
import { budgetUpdate, type BudgetKind } from "@/lib/meta/manage";
import { toMinorUnits } from "@/lib/meta/money";

export const MASSA_MAX = 100;
export type AcaoMassa = "pausar" | "ativar" | "orcamento" | "duplicar" | "excluir";
export type AjusteOrcamento = { modo: "valor"; valor: number } | { modo: "percentual"; percentual: number };
export type ResultadoItem = { id: string; ok: boolean; erro?: string };

// orçamento novo em unidades menores, no mesmo tipo (diário/vitalício) que o objeto já usa;
// o percentual parte do valor atual na Meta e nunca desce abaixo de 1 unidade da moeda (o mínimo da edição individual)
export function novoOrcamento(
  obj: { daily_budget?: string; lifetime_budget?: string }, ajuste: AjusteOrcamento, currency: string | null,
): { ok: true; field: string; minor: number } | { ok: false; error: string } {
  const kind: BudgetKind | null = Number(obj.daily_budget ?? 0) > 0 ? "daily" : Number(obj.lifetime_budget ?? 0) > 0 ? "lifetime" : null;
  if (!kind) return { ok: false, error: "Este item não tem orçamento próprio; o orçamento fica no nível acima." };
  if (ajuste.modo === "valor") return budgetUpdate(obj, kind, ajuste.valor, currency);
  if (!currency) return { ok: false, error: "Não foi possível descobrir a moeda da conta; o orçamento não foi alterado." };
  const atual = Number(obj[`${kind}_budget`]);
  const minor = Math.max(Math.round((atual * (100 + ajuste.percentual)) / 100), toMinorUnits(1, currency));
  return { ok: true, field: `${kind}_budget`, minor };
}

export function resumoMassa(resultados: ResultadoItem[]): { ok: number; falhas: number } {
  const ok = resultados.filter((r) => r.ok).length;
  return { ok, falhas: resultados.length - ok };
}
