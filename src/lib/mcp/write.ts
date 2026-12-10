import type { SupabaseClient } from "@supabase/supabase-js";
import { canAct } from "@/lib/auth/permissions";
import { graph, MetaError } from "@/lib/meta/client";
import {
  loadConnectionAppsWithSecrets,
  markAppFailure,
  markAppUsed,
  metaFailureReason,
  resolveConnectionCredentials,
  sanitizeAppError,
  withAppFallback,
  type ConnectionAppsDb,
  type ConnectionFallbackRow,
} from "@/lib/meta/connection-apps";
import { budgetUpdate, LEVEL_FIELD, levelMatches, type BudgetKind } from "@/lib/meta/manage";
import { loadConnectionProxyById, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import { ToolError, type McpMember } from "./data";

// MCP server writes (only keys with the "escrita" scope): the same Meta calls as the Campaigns screen
// (src/app/(app)/campanhas/actions.ts). They run with the admin client, without a session, so they check here what the screen checks:
// role other than viewer, canAct on the object's account and, through Meta, that the object really belongs to that account and level.
type Db = SupabaseClient;
type Level = "campaign" | "adset" | "ad";
export type ToolContext = { db: Db; me: McpMember; keyId: string };
type MetaCall = { token: string; appSecret: string | undefined; proxy: ProxyConfig | null };
type Target = MetaCall & { obj: Record<string, unknown>; level: Level; currency: () => Promise<string | null> };

const metaErrorText = (e: MetaError) =>
  e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
    : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde um instante."
    : e.kind === "temporary" ? "A Meta não respondeu direito; confira no Gerenciador antes de repetir."
    : e.userMessage;

// AdsForge only stores the objects it published (bulk_items): that's where the account comes from, to check permission before Meta
type TrackedObject = { account: string; level: Level; isTest: boolean };
async function locate({ db, me }: ToolContext, fbId: string): Promise<TrackedObject> {
  const { data, error } = await db.from("bulk_items").select("ad_account_id,level,bulk_jobs(is_warmup_test)").eq("fb_id", fbId).eq("status", "done").limit(1);
  if (error) throw new Error(error.message);
  const o = (data as { ad_account_id: string; level: Level; bulk_jobs: { is_warmup_test?: boolean } | null }[] | null)?.[0];
  // an account without permission answers the same as a missing object: doesn't confirm what's in other people's accounts
  if (!o || !canAct(me.role, o.ad_account_id, me.allowedAccountIds)) throw new ToolError("Objeto não encontrado entre os publicados pelo AdsForge nas contas em que você pode agir.");
  return { account: o.ad_account_id, level: o.level, isTest: !!o.bulk_jobs?.is_warmup_test };
}

// like accountToken (src/lib/meta/account-token.ts), but reading the account through the admin client: the key has no session
async function credentials(db: Db, account: string) {
  const { data: a } = await db.from("ad_accounts").select("connection_id,fb_account_id,currency").eq("id", account).maybeSingle();
  if (!a?.connection_id) throw new ToolError("A conta não tem conexão.");
  const { data: c } = await db.from("connections").select("id,name,kind,token_enc,app_secret_enc,app_id,status,last_error").eq("id", a.connection_id).maybeSingle();
  if (!c) throw new ToolError("Conexão não encontrada.");
  const proxy = await loadConnectionProxyById(db as unknown as ProxyDbLike, a.connection_id);
  if (proxy && "blocked" in proxy) throw new ToolError(proxy.blocked);
  let r: ReturnType<typeof resolveConnectionCredentials>;
  try {
    r = resolveConnectionCredentials(await loadConnectionAppsWithSecrets(db as unknown as ConnectionAppsDb, a.connection_id), c as ConnectionFallbackRow);
  } catch {
    throw new ToolError("Não foi possível usar a conexão.");
  }
  if (!r.credentials.length) throw new ToolError(r.exhaustedReason === "auth" ? "Todos os apps deste perfil estão expirados." : "Nenhum app ativo disponível neste perfil.");
  return { fb: String(a.fb_account_id).replace(/^act_/, ""), currency: (a.currency as string | null) || null, proxy, candidates: r.credentials };
}

async function logAction({ db, me, keyId }: ToolContext, action: string, level: Level | null, fbId: string, errorMessage: string | null, detail: Record<string, unknown>) {
  const { data: m } = await db.from("members").select("name").eq("user_id", me.userId).maybeSingle();
  const { error } = await db.from("activity_log").insert({
    user_id: me.userId, actor_name: m?.name ?? null, action, target_type: level, target_id: fbId, result: errorMessage ? "erro" : "ok",
    detail: { ...detail, origem: "mcp", chave: keyId, ...(errorMessage ? { error: errorMessage } : {}) },
  });
  if (error) console.error("mcp activity_log:", error.message);
}

// locates, checks permission, the action's rule, level and account at Meta, runs with app rotation (withAppFallback) and logs to history
async function act(ctx: ToolContext, action: string, fbId: string, fields: string, refusal: (o: TrackedObject) => string | null, body: (a: Target) => Promise<void>, detail: Record<string, unknown>) {
  let level: Level | null = null, account: string | null = null, errorMessage: string | null = null;
  try {
    if (ctx.me.role === "visualizador") throw new ToolError("Você não tem permissão para esta ação.");
    const o = await locate(ctx, fbId);
    ({ account, level } = o);
    const reason = refusal(o);
    if (reason) throw new ToolError(reason);
    const n = o.level;
    const cred = await credentials(ctx.db, o.account);
    const db = ctx.db as unknown as ConnectionAppsDb;
    await withAppFallback(cred.candidates, async ({ token, appSecret }) => {
      const c = { token, appSecret, proxy: cred.proxy };
      // the level's field only exists on the right node type: doesn't let a campaign be treated as an ad
      const obj = await graph<Record<string, unknown>>(token, fbId, { params: { fields: `account_id,${LEVEL_FIELD[n]},${fields}` }, appSecret, proxy: cred.proxy });
      if (String(obj.account_id) !== cred.fb) throw new ToolError("Este objeto não pertence à conta registrada no AdsForge.");
      if (!levelMatches(n, obj)) throw new ToolError("O objeto não é do tipo registrado no AdsForge.");
      const currency = async () => cred.currency ?? (await graph<{ currency?: string }>(token, `act_${cred.fb}`, { params: { fields: "currency" }, appSecret, proxy: cred.proxy }).catch(() => ({}) as { currency?: string })).currency ?? null;
      await body({ ...c, obj, level: n, currency });
    }, {
      onSuccess: async (a) => { if (a.id) await markAppUsed(db, a.id).catch(() => {}); },
      onFailure: async (a, e) => { if (!a.id) return; const { kind, message } = metaFailureReason(e); await markAppFailure(db, a.id, kind, message).catch(() => {}); },
    });
  } catch (e) {
    if (e instanceof ToolError) errorMessage = e.message;
    else if (e instanceof MetaError) errorMessage = metaErrorText(e);
    else {
      console.error(`mcp ${action}:`, sanitizeAppError(e instanceof Error ? e.message : String(e)));
      errorMessage = "Não foi possível concluir a ação agora.";
    }
  }
  await logAction(ctx, action, level, fbId, errorMessage, { accountId: account, ...detail });
  if (errorMessage) throw new ToolError(errorMessage);
}

const post = (a: MetaCall, fbId: string, params: Record<string, unknown>) => graph(a.token, fbId, { method: "POST", params, appSecret: a.appSecret, proxy: a.proxy });

export async function changeStatus(ctx: ToolContext, fbId: string, status: "ACTIVE" | "PAUSED") {
  // test/warmup campaigns (0027) are born and stay paused: the assistant doesn't turn them on
  const refusal = (o: TrackedObject) => (status === "ACTIVE" && o.isTest ? "Este objeto é de um lote de teste/aquecimento, que fica pausado: o assistente não o ativa." : null);
  await act(ctx, "campanha.status", fbId, "status", refusal, async (a) => { await post(a, fbId, { status }); }, { status });
  return { id_facebook: fbId, status };
}

export async function updateBudget(ctx: ToolContext, fbId: string, kind: BudgetKind, amount: number) {
  let minor = 0;
  await act(ctx, "campanha.orcamento", fbId, "daily_budget,lifetime_budget", (o) => (o.level === "ad" ? "Só campanhas e conjuntos têm orçamento." : null), async (a) => {
    const u = budgetUpdate(a.obj as { daily_budget?: string; lifetime_budget?: string }, kind, amount, await a.currency());
    if (!u.ok) throw new ToolError(u.error);
    minor = u.minor;
    await post(a, fbId, { [u.field]: u.minor });
  }, { kind, amount });
  return { id_facebook: fbId, tipo: kind, valor: amount, unidades_menores: minor };
}
