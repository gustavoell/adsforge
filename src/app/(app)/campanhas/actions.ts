"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graph, MetaError } from "@/lib/meta/client";
import { budgetUpdate, copyBlock, LEVEL_FIELD, levelMatches, type BudgetKind } from "@/lib/meta/manage";
import { BULK_MAX, newBudget, summarizeBulk, type BulkActionKind, type BudgetAdjustment, type ItemResult } from "./bulk";

type R = { ok: true } | { ok: false; error: string };
type Level = "campaign" | "adset" | "ad";
const levelSchema = z.enum(["campaign", "adset", "ad"]);
const fbIdSchema = z.string().regex(/^\d{5,25}$/, "Objeto inválido.");

const AUTH_ERROR = "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook.";
const RATE_LIMIT_ERROR = "A Meta limitou as chamadas; aguarde um instante.";
const errorMessage = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? AUTH_ERROR
      : e.kind === "rate_limit" ? RATE_LIMIT_ERROR
      : e.kind === "temporary" ? "A Meta não respondeu direito; confira no Gerenciador antes de repetir."
      : e.userMessage
    : "Falha ao falar com a Meta.";

// Checks permission (canAct on the account), uses the connection's token and ensures the object belongs to the given account
// (the client only sends the account id; Meta says who owns the object).
async function act(
  action: string, accountId: string, level: Level, fbId: string, fields: string,
  body: (c: { token: string; appSecret: string | undefined; proxy: import("@/lib/proxy/types").ProxyConfig | null; currency: string | null; obj: Record<string, any> }) => Promise<string | null>, // eslint-disable-line @typescript-eslint/no-explicit-any
  detail?: Record<string, unknown>,
): Promise<R> {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  let error: string | null = null;
  try {
    const ids = z.object({ a: z.uuid(), l: levelSchema, f: fbIdSchema }).safeParse({ a: accountId, l: level, f: fbId });
    if (me.role === "visualizador") error = "Você não tem permissão para esta ação.";
    else if (!ids.success) error = "Objeto inválido.";
    else {
      const t = await accountToken(accountId, me);
      if (typeof t === "string") error = t;
      else {
        // the level field only exists on the right node type: prevents treating a campaign as an ad
        const obj = await graph<Record<string, any>>(t.token, fbId, { params: { fields: `account_id,${LEVEL_FIELD[level]},${fields}` }, appSecret: t.appSecret, proxy: t.proxy }); // eslint-disable-line @typescript-eslint/no-explicit-any
        const fb = t.fb.replace(/^act_/, "");
        if (String(obj.account_id) !== fb) error = "Este objeto não pertence à conta selecionada.";
        else if (!levelMatches(level, obj)) error = "O objeto não é do tipo informado.";
        else {
          // currency from the account record; if missing, ask Meta; without a currency, budget is left untouched
          const currency = t.currency ?? (await graph<{ currency?: string }>(t.token, `act_${fb}`, { params: { fields: "currency" }, appSecret: t.appSecret, proxy: t.proxy }).catch(() => ({}) as { currency?: string })).currency ?? null;
          error = await body({ token: t.token, appSecret: t.appSecret, proxy: t.proxy, currency, obj });
        }
      }
    }
  } catch (e) {
    error = errorMessage(e);
  }
  await logActivity({ action, targetType: level, targetId: fbId, result: error ? "erro" : "ok", detail: { accountId, ...detail, ...(error ? { error } : {}) } });
  return error ? { ok: false, error } : { ok: true };
}

export async function setStatus(accountId: string, level: Level, fbId: string, status: "ACTIVE" | "PAUSED"): Promise<R> {
  if (status !== "ACTIVE" && status !== "PAUSED") return { ok: false, error: "Status inválido." };
  return act("campanha.status", accountId, level, fbId, "status", async ({ token, appSecret, proxy }) => {
    await graph(token, fbId, { method: "POST", params: { status }, appSecret, proxy });
    return null;
  }, { status });
}

export async function setBudget(accountId: string, level: "campaign" | "adset", fbId: string, kind: BudgetKind, amount: number): Promise<R> {
  if (level !== "campaign" && level !== "adset") return { ok: false, error: "Só campanhas e conjuntos têm orçamento." };
  return act("campanha.orcamento", accountId, level, fbId, "daily_budget,lifetime_budget", async ({ token, appSecret, proxy, currency, obj }) => {
    const u = budgetUpdate(obj, kind, Number(amount), currency);
    if (!u.ok) return u.error;
    await graph(token, fbId, { method: "POST", params: { [u.field]: u.minor }, appSecret, proxy });
    return null;
  }, { kind, amount });
}

export async function duplicateCampaign(accountId: string, fbId: string): Promise<R> {
  return act("campanha.duplicar", accountId, "campaign", fbId, "name,adsets.limit(0).summary(true),ads.limit(0).summary(true)", async ({ token, appSecret, proxy, obj }) => {
    // a synchronous copy only handles a few children: count ad sets + ads first
    const block = copyBlock(obj.adsets?.summary?.total_count, obj.ads?.summary?.total_count);
    if (block) return block;
    await graph(token, `${fbId}/copies`, { method: "POST", params: { deep_copy: true, status_option: "PAUSED" }, appSecret, proxy });
    return null;
  });
}

export async function deleteObject(accountId: string, level: Level, fbId: string): Promise<R> {
  return act("campanha.excluir", accountId, level, fbId, "name", async ({ token, appSecret, proxy }) => {
    await graph(token, fbId, { method: "DELETE", appSecret, proxy });
    return null;
  });
}

// activity_log.detail keeps the original Portuguese keys (persisted, shown as-is in History)
const adjustmentDetail = (a: BudgetAdjustment) => (a.mode === "valor" ? { modo: a.mode, valor: a.value } : { modo: a.mode, percentual: a.percent });

async function adjustBudget(accountId: string, level: Level, fbId: string, adjustment: BudgetAdjustment): Promise<R> {
  if (level === "ad") return { ok: false, error: "Só campanhas e conjuntos têm orçamento." };
  return act("campanha.orcamento", accountId, level, fbId, "daily_budget,lifetime_budget", async ({ token, appSecret, proxy, currency, obj }) => {
    const u = newBudget(obj, adjustment, currency);
    if (!u.ok) return u.error;
    await graph(token, fbId, { method: "POST", params: { [u.field]: u.minor }, appSecret, proxy });
    return null;
  }, { ...adjustmentDetail(adjustment), massa: true });
}

const bulkSchema = z.object({
  action: z.enum(["pausar", "ativar", "orcamento", "duplicar", "excluir"]),
  items: z.array(z.object({ accountId: z.uuid(), id: fbIdSchema, level: levelSchema })).min(1).max(BULK_MAX),
  confirm: z.boolean().optional(),
  budget: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("valor"), value: z.number().min(1).max(1e9) }),
    z.object({ mode: z.literal("percentual"), percent: z.number().min(-90).max(1000).refine((p) => p !== 0) }),
  ]).optional(),
});

type Item = z.infer<typeof bulkSchema>["items"][number];

function execute(action: BulkActionKind, it: Item, adjustment: BudgetAdjustment | undefined): Promise<R> {
  switch (action) {
    case "pausar": return setStatus(it.accountId, it.level, it.id, "PAUSED");
    case "ativar": return setStatus(it.accountId, it.level, it.id, "ACTIVE");
    case "excluir": return deleteObject(it.accountId, it.level, it.id);
    case "duplicar": return it.level === "campaign" ? duplicateCampaign(it.accountId, it.id) : Promise.resolve({ ok: false, error: "Só campanhas podem ser duplicadas." });
    case "orcamento": return adjustBudget(it.accountId, it.level, it.id, adjustment!);
  }
}

// One action per job: validates everything first, refuses only the items of accounts without canAct and runs one item at a time
// (per-token pace and backoff live in the Graph API client). Executed items are logged by the individual
// action; refused or interrupted ones only go into the job summary.
export async function bulkAction(input: {
  action: BulkActionKind; items: { accountId: string; id: string; level: Level }[]; confirm?: boolean; budget?: BudgetAdjustment;
}): Promise<{ ok: true; results: ItemResult[] } | { ok: false; error: string }> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  const p = bulkSchema.safeParse(input);
  if (!p.success) return { ok: false, error: Array.isArray(input?.items) && input.items.length > BULK_MAX ? `Selecione no máximo ${BULK_MAX} itens por vez.` : "Seleção inválida." };
  const { action, confirm, budget } = p.data;
  if (action === "ativar" && confirm !== true) return { ok: false, error: "Confirme a ativação: os itens voltam a gastar orçamento." };
  if (action === "orcamento" && !budget) return { ok: false, error: "Informe o novo orçamento." };

  const key = (it: Item) => `${it.accountId}:${it.id}`;
  const items = [...new Map(p.data.items.map((it) => [key(it), it])).values()];
  const byAccount = new Map<string, Item[]>();
  for (const it of items) byAccount.set(it.accountId, [...(byAccount.get(it.accountId) ?? []), it]);
  const byKey = new Map<string, ItemResult>();
  for (const [accountId, group] of byAccount) {
    // an expired token or a Meta rate limit applies to the whole account: insisting only deepens the block
    let stop: string | null = canAct(me.role, accountId, me.allowedAccountIds) ? null : "Sem permissão nesta conta.";
    for (const it of group) {
      const r: R = stop ? { ok: false, error: stop } : await execute(action, it, budget);
      if (!r.ok && (r.error === AUTH_ERROR || r.error === RATE_LIMIT_ERROR)) stop = `Não executado: ${r.error}`;
      byKey.set(key(it), r.ok ? { id: it.id, ok: true } : { id: it.id, ok: false, error: r.error });
    }
  }
  const results = items.map((it) => byKey.get(key(it))!);
  const { ok, failures } = summarizeBulk(results);
  await logActivity({ action: "campanha.massa", targetType: "lote", result: failures ? "erro" : "ok", detail: { acao: action, total: results.length, ok, falhas: failures, ...(budget ? { orcamento: adjustmentDetail(budget) } : {}) } });
  return { ok: true, results };
}
