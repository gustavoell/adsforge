"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken, withAccountTokenFallback, type AccountTokenAuth } from "@/lib/meta/account-token";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { montarRegra, regraSchema, resumirRegra, type RegraInput, type RegraMeta, type RegraResumo } from "@/lib/meta/regras";

type Fail = { ok: false; error: string };
type Auth = AccountTokenAuth & { act: string };

const uuid = z.uuid();
const regraId = z.string().regex(/^\d{5,25}$/);
const SEM_PAPEL = "Você não tem permissão para esta ação.";
const SEM_CONTA = "Sem permissão nesta conta.";

const erro = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
      : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde alguns minutos e tente de novo."
      : e.kind === "permission" ? "O perfil desta conta não tem permissão na Meta para gerenciar regras."
      : e.kind === "temporary" ? "A Meta não respondeu direito; tente de novo."
      : e.userMessage
    : "Falha ao falar com a Meta.";

const comAct = (t: AccountTokenAuth | string): Auth | string =>
  typeof t === "string" ? t : { ...t, act: `act_${t.fb.replace(/^act_/, "")}` };

// requireMember fora de qualquer try: redirect() não pode ser engolido
async function podeEscrever(accountId: string) {
  const me = await requireMember();
  if (me.role === "visualizador") return SEM_PAPEL;
  if (!uuid.safeParse(accountId).success) return "Conta inválida.";
  if (!canAct(me.role, accountId, me.allowedAccountIds)) return SEM_CONTA;
  return me;
}

export async function listarRegras(accountId: string): Promise<{ ok: true; regras: RegraResumo[] } | Fail> {
  const me = await requireMember();
  if (!uuid.safeParse(accountId).success) return { ok: false, error: "Conta inválida." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: SEM_CONTA };
  const t = comAct(await accountToken(accountId, me, false));
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const regras = await withAccountTokenFallback(t, (c) => graphPaged<RegraMeta>(
      c.token, `${t.act}/adrules_library`,
      { fields: "id,name,status,evaluation_spec,execution_spec,schedule_spec,updated_time", limit: 100 },
      { appSecret: c.appSecret, proxy: c.proxy },
    ));
    const moeda = t.currency ?? "BRL";
    return { ok: true, regras: regras.filter((r) => r.status !== "DELETED").map((r) => resumirRegra(r, moeda)) };
  } catch (e) {
    return { ok: false, error: erro(e) };
  }
}

// a regra nasce desativada, salvo pedido explícito: o usuário revisa antes de a Meta começar a pausar ou mexer em orçamento
export async function criarRegra(input: { accountId: string; ativar: boolean; regra: RegraInput }): Promise<{ ok: true; id: string } | Fail> {
  const me = await podeEscrever(input?.accountId);
  if (typeof me === "string") return { ok: false, error: me };
  const p = z.object({ ativar: z.boolean(), regra: regraSchema }).safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados da regra inválidos." };
  const t = comAct(await accountToken(input.accountId, me, true));
  if (typeof t === "string") return { ok: false, error: t };
  const spec = montarRegra(p.data.regra, t.currency ?? "BRL");
  let id = "";
  let falha: string | null = null;
  try {
    const r = await withAccountTokenFallback(t, (c) => graph<{ id: string }>(c.token, `${t.act}/adrules_library`, {
      method: "POST", appSecret: c.appSecret, proxy: c.proxy,
      params: { ...spec, status: p.data.ativar ? "ENABLED" : "DISABLED" },
    }));
    id = r.id;
  } catch (e) {
    falha = erro(e);
  }
  await logActivity({
    action: "regra.criar", targetType: "ad_rule", targetId: id || undefined, result: falha ? "erro" : "ok",
    detail: { accountId: input.accountId, modelo: p.data.regra.modelo, ativa: p.data.ativar, ...(falha ? { error: falha } : {}) },
  });
  return falha ? { ok: false, error: falha } : { ok: true, id };
}

// confere na Meta que a regra é desta conta antes de alterar (o id vem do navegador)
async function daConta(t: Auth, id: string) {
  const r = await withAccountTokenFallback(t, (c) => graph<{ account_id?: string }>(c.token, id, { appSecret: c.appSecret, proxy: c.proxy, params: { fields: "account_id" } }));
  return String(r.account_id ?? "").replace(/^act_/, "") === t.act.slice(4);
}

async function alterar(
  accountId: string, ruleId: string, action: string, detail: Record<string, unknown>,
  fazer: (c: { token: string; appSecret: string | undefined; proxy: AccountTokenAuth["proxy"] }) => Promise<unknown>,
): Promise<{ ok: true } | Fail> {
  const me = await podeEscrever(accountId);
  if (typeof me === "string") return { ok: false, error: me };
  if (!regraId.safeParse(ruleId).success) return { ok: false, error: "Regra inválida." };
  const t = comAct(await accountToken(accountId, me, true));
  if (typeof t === "string") return { ok: false, error: t };
  let falha: string | null = null;
  try {
    if (!(await daConta(t, ruleId))) falha = "Esta regra não pertence à conta selecionada.";
    else await withAccountTokenFallback(t, fazer);
  } catch (e) {
    falha = erro(e);
  }
  await logActivity({ action, targetType: "ad_rule", targetId: ruleId, result: falha ? "erro" : "ok", detail: { accountId, ...detail, ...(falha ? { error: falha } : {}) } });
  return falha ? { ok: false, error: falha } : { ok: true };
}

export async function alterarStatusRegra(accountId: string, ruleId: string, ativa: boolean): Promise<{ ok: true } | Fail> {
  if (typeof ativa !== "boolean") return { ok: false, error: "Status inválido." };
  const status = ativa ? "ENABLED" : "DISABLED";
  return alterar(accountId, ruleId, "regra.status", { status }, (c) =>
    graph(c.token, ruleId, { method: "POST", appSecret: c.appSecret, proxy: c.proxy, params: { status } }));
}

export async function excluirRegra(accountId: string, ruleId: string): Promise<{ ok: true } | Fail> {
  return alterar(accountId, ruleId, "regra.excluir", {}, (c) =>
    graph(c.token, ruleId, { method: "DELETE", appSecret: c.appSecret, proxy: c.proxy }));
}
