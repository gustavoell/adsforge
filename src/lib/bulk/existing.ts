import type { GraphOpts } from "@/lib/meta/client";
import type { BulkConfig } from "./schema";

type GraphFn = <T>(token: string, path: string, opts?: GraphOpts) => Promise<T>;

// Confere na Meta que a campanha é da conta escolhida (e que tipo/objetivo batem) antes de gravar itens.
// Devolve mensagem pt-BR de erro ou null. Falha da Meta também recusa: nunca assume que é válida.
export async function verifyExistingCampaign(
  g: GraphFn, token: string, appSecret: string | undefined, fbAccount: string, ex: NonNullable<BulkConfig["existingCampaign"]>, config: Pick<BulkConfig, "objective" | "bidStrategy" | "schedule">,
): Promise<string | null> {
  let c: { account_id?: string; objective?: string; daily_budget?: string; lifetime_budget?: string; bid_strategy?: string };
  try {
    c = await g(token, ex.id, { params: { fields: "account_id,objective,daily_budget,lifetime_budget,bid_strategy" }, appSecret });
  } catch {
    return "Não foi possível conferir a campanha existente na Meta. Tente de novo.";
  }
  const strip = (s?: string) => (s ?? "").replace(/^act_/, "");
  if (!c.account_id || strip(c.account_id) !== strip(fbAccount)) return "A campanha escolhida não pertence à conta de anúncio selecionada.";
  if (c.objective !== config.objective) return "O objetivo escolhido não é o da campanha existente.";
  const cbo = !!(Number(c.daily_budget) || Number(c.lifetime_budget));
  if (cbo !== (ex.budgetMode === "CBO")) return "O tipo de orçamento (CBO/ABO) não confere com o da campanha existente.";
  if (cbo && c.bid_strategy && c.bid_strategy !== config.bidStrategy) return "A estratégia de lance não é a da campanha existente.";
  if (Number(c.lifetime_budget) && !config.schedule?.end) return "A campanha existente tem orçamento total: informe a data de término.";
  return null;
}
