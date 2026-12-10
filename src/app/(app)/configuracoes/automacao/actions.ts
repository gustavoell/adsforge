"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken, withAccountTokenFallback, type AccountTokenAuth } from "@/lib/meta/account-token";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { buildRule, ruleSchema, summarizeRule, type RuleInput, type MetaRule, type RuleSummary } from "@/lib/meta/ad-rules";

type Fail = { ok: false; error: string };
type Auth = AccountTokenAuth & { act: string };

const uuid = z.uuid();
const ruleIdSchema = z.string().regex(/^\d{5,25}$/);
const NO_ROLE = "Você não tem permissão para esta ação.";
const NO_ACCOUNT = "Sem permissão nesta conta.";

const metaRuleError = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
      : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
      : e.kind === "permission" ? "O perfil desta conta não tem permissão na Meta para gerenciar regras."
      : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
      : e.userMessage
    : "Falha ao falar com a Meta.";

const withAct = (t: AccountTokenAuth | string): Auth | string =>
  typeof t === "string" ? t : { ...t, act: `act_${t.fb.replace(/^act_/, "")}` };

// requireMember outside any try: redirect() must not be swallowed
async function canWrite(accountId: string) {
  const me = await requireMember();
  if (me.role === "visualizador") return NO_ROLE;
  if (!uuid.safeParse(accountId).success) return "Conta inválida.";
  if (!canAct(me.role, accountId, me.allowedAccountIds)) return NO_ACCOUNT;
  return me;
}

export async function listRulesAction(accountId: string): Promise<{ ok: true; rules: RuleSummary[] } | Fail> {
  const me = await requireMember();
  if (!uuid.safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: NO_ACCOUNT };
  const t = withAct(await accountToken(accountId, me, false));
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const rules = await withAccountTokenFallback(t, (c) => graphPaged<MetaRule>(
      c.token, `${t.act}/adrules_library`,
      { fields: "id,name,status,evaluation_spec,execution_spec,schedule_spec,updated_time", limit: 100 },
      { appSecret: c.appSecret, proxy: c.proxy },
    ));
    const currency = t.currency ?? "BRL";
    return { ok: true, rules: rules.filter((r) => r.status !== "DELETED").map((r) => summarizeRule(r, currency)) };
  } catch (e) {
    return { ok: false, error: metaRuleError(e) };
  }
}

// the rule is created disabled unless explicitly asked: the user reviews it before Meta starts pausing or changing budgets
export async function createRuleAction(input: { accountId: string; activate: boolean; rule: RuleInput }): Promise<{ ok: true; id: string } | Fail> {
  const me = await canWrite(input?.accountId);
  if (typeof me === "string") return { ok: false, error: me };
  const p = z.object({ activate: z.boolean(), rule: ruleSchema }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados da regra inválidos." };
  const t = withAct(await accountToken(input.accountId, me, true));
  if (typeof t === "string") return { ok: false, error: t };
  const spec = buildRule(p.data.rule, t.currency ?? "BRL");
  let id = "";
  let failure: string | null = null;
  try {
    const r = await withAccountTokenFallback(t, (c) => graph<{ id: string }>(c.token, `${t.act}/adrules_library`, {
      method: "POST", appSecret: c.appSecret, proxy: c.proxy,
      params: { ...spec, status: p.data.activate ? "ENABLED" : "DISABLED" },
    }));
    id = r.id;
  } catch (e) {
    failure = metaRuleError(e);
  }
  await logActivity({
    action: "regra.criar", targetType: "ad_rule", targetId: id || undefined, result: failure ? "erro" : "ok",
    detail: { accountId: input.accountId, modelo: p.data.rule.modelo, ativa: p.data.activate, ...(failure ? { error: failure } : {}) },
  });
  return failure ? { ok: false, error: failure } : { ok: true, id };
}

// checks on Meta that the rule belongs to this account before changing it (the id comes from the browser)
async function belongsToAccount(t: Auth, id: string) {
  const r = await withAccountTokenFallback(t, (c) => graph<{ account_id?: string }>(c.token, id, { appSecret: c.appSecret, proxy: c.proxy, params: { fields: "account_id" } }));
  return String(r.account_id ?? "").replace(/^act_/, "") === t.act.slice(4);
}

async function changeRule(
  accountId: string, ruleId: string, action: string, detail: Record<string, unknown>,
  perform: (c: { token: string; appSecret: string | undefined; proxy: AccountTokenAuth["proxy"] }) => Promise<unknown>,
): Promise<{ ok: true } | Fail> {
  const me = await canWrite(accountId);
  if (typeof me === "string") return { ok: false, error: me };
  if (!ruleIdSchema.safeParse(ruleId).success) return { ok: false, error: "Regra inválida." };
  const t = withAct(await accountToken(accountId, me, true));
  if (typeof t === "string") return { ok: false, error: t };
  let failure: string | null = null;
  try {
    if (!(await belongsToAccount(t, ruleId))) failure = "Esta regra não pertence à conta selecionada.";
    else await withAccountTokenFallback(t, perform);
  } catch (e) {
    failure = metaRuleError(e);
  }
  await logActivity({ action, targetType: "ad_rule", targetId: ruleId, result: failure ? "erro" : "ok", detail: { accountId, ...detail, ...(failure ? { error: failure } : {}) } });
  return failure ? { ok: false, error: failure } : { ok: true };
}

export async function setRuleStatusAction(accountId: string, ruleId: string, enabled: boolean): Promise<{ ok: true } | Fail> {
  if (typeof enabled !== "boolean") return { ok: false, error: "Status inválido." };
  const status = enabled ? "ENABLED" : "DISABLED";
  return changeRule(accountId, ruleId, "regra.status", { status }, (c) =>
    graph(c.token, ruleId, { method: "POST", appSecret: c.appSecret, proxy: c.proxy, params: { status } }));
}

export async function deleteRuleAction(accountId: string, ruleId: string): Promise<{ ok: true } | Fail> {
  return changeRule(accountId, ruleId, "regra.excluir", {}, (c) =>
    graph(c.token, ruleId, { method: "DELETE", appSecret: c.appSecret, proxy: c.proxy }));
}
