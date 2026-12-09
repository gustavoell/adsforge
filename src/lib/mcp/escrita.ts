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
import { ErroFerramenta, type Membro } from "./dados";

// Escritas do servidor MCP (só chaves com escopo "escrita"): as mesmas chamadas à Meta da tela Campanhas
// (src/app/(app)/campanhas/actions.ts). Rodam com o cliente admin, sem sessão, então conferem aqui o que a tela confere:
// papel diferente de visualizador, canAct na conta do objeto e, pela Meta, que o objeto é mesmo daquela conta e daquele nível.
type Db = SupabaseClient;
type Nivel = "campaign" | "adset" | "ad";
export type Contexto = { db: Db; me: Membro; keyId: string };
type Chamada = { token: string; appSecret: string | undefined; proxy: ProxyConfig | null };
type Alvo = Chamada & { obj: Record<string, unknown>; nivel: Nivel; moeda: () => Promise<string | null> };

const erroMeta = (e: MetaError) =>
  e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook."
    : e.kind === "rate_limit" ? "A Meta limitou as chamadas; aguarde um instante."
    : e.kind === "temporary" ? "A Meta não respondeu direito; confira no Gerenciador antes de repetir."
    : e.userMessage;

// o AdsForge só guarda os objetos que publicou (bulk_items): é dali que sai a conta, para conferir a permissão antes da Meta
type Objeto = { conta: string; nivel: Nivel; teste: boolean };
async function localizar({ db, me }: Contexto, fbId: string): Promise<Objeto> {
  const { data, error } = await db.from("bulk_items").select("ad_account_id,level,bulk_jobs(is_warmup_test)").eq("fb_id", fbId).eq("status", "done").limit(1);
  if (error) throw new Error(error.message);
  const o = (data as { ad_account_id: string; level: Nivel; bulk_jobs: { is_warmup_test?: boolean } | null }[] | null)?.[0];
  // conta sem permissão responde igual a objeto inexistente: não confirma o que há nas contas dos outros
  if (!o || !canAct(me.role, o.ad_account_id, me.allowedAccountIds)) throw new ErroFerramenta("Objeto não encontrado entre os publicados pelo AdsForge nas contas em que você pode agir.");
  return { conta: o.ad_account_id, nivel: o.level, teste: !!o.bulk_jobs?.is_warmup_test };
}

// como accountToken (src/lib/meta/account-token.ts), mas lendo a conta pelo cliente admin: a chave não tem sessão
async function credenciais(db: Db, conta: string) {
  const { data: a } = await db.from("ad_accounts").select("connection_id,fb_account_id,currency").eq("id", conta).maybeSingle();
  if (!a?.connection_id) throw new ErroFerramenta("A conta não tem conexão.");
  const { data: c } = await db.from("connections").select("id,name,kind,token_enc,app_secret_enc,app_id,status,last_error").eq("id", a.connection_id).maybeSingle();
  if (!c) throw new ErroFerramenta("Conexão não encontrada.");
  const proxy = await loadConnectionProxyById(db as unknown as ProxyDbLike, a.connection_id);
  if (proxy && "blocked" in proxy) throw new ErroFerramenta(proxy.blocked);
  let r: ReturnType<typeof resolveConnectionCredentials>;
  try {
    r = resolveConnectionCredentials(await loadConnectionAppsWithSecrets(db as unknown as ConnectionAppsDb, a.connection_id), c as ConnectionFallbackRow);
  } catch {
    throw new ErroFerramenta("Não foi possível usar a conexão.");
  }
  if (!r.credentials.length) throw new ErroFerramenta(r.exhaustedReason === "auth" ? "Todos os apps deste perfil estão expirados." : "Nenhum app ativo disponível neste perfil.");
  return { fb: String(a.fb_account_id).replace(/^act_/, ""), moeda: (a.currency as string | null) || null, proxy, candidatos: r.credentials };
}

async function registrar({ db, me, keyId }: Contexto, acao: string, nivel: Nivel | null, fbId: string, erro: string | null, detalhe: Record<string, unknown>) {
  const { data: m } = await db.from("members").select("name").eq("user_id", me.userId).maybeSingle();
  const { error } = await db.from("activity_log").insert({
    user_id: me.userId, actor_name: m?.name ?? null, action: acao, target_type: nivel, target_id: fbId, result: erro ? "erro" : "ok",
    detail: { ...detalhe, origem: "mcp", chave: keyId, ...(erro ? { error: erro } : {}) },
  });
  if (error) console.error("mcp activity_log:", error.message);
}

// localiza, confere permissão, a regra da ação, nível e conta na Meta, executa com rodízio de apps (withAppFallback) e registra no histórico
async function agir(ctx: Contexto, acao: string, fbId: string, campos: string, recusa: (o: Objeto) => string | null, corpo: (a: Alvo) => Promise<void>, detalhe: Record<string, unknown>) {
  let nivel: Nivel | null = null, conta: string | null = null, erro: string | null = null;
  try {
    if (ctx.me.role === "visualizador") throw new ErroFerramenta("Você não tem permissão para esta ação.");
    const o = await localizar(ctx, fbId);
    ({ conta, nivel } = o);
    const motivo = recusa(o);
    if (motivo) throw new ErroFerramenta(motivo);
    const n = o.nivel;
    const cred = await credenciais(ctx.db, o.conta);
    const db = ctx.db as unknown as ConnectionAppsDb;
    await withAppFallback(cred.candidatos, async ({ token, appSecret }) => {
      const c = { token, appSecret, proxy: cred.proxy };
      // o campo do nível só existe no tipo certo de nó: não deixa tratar uma campanha como anúncio
      const obj = await graph<Record<string, unknown>>(token, fbId, { params: { fields: `account_id,${LEVEL_FIELD[n]},${campos}` }, appSecret, proxy: cred.proxy });
      if (String(obj.account_id) !== cred.fb) throw new ErroFerramenta("Este objeto não pertence à conta registrada no AdsForge.");
      if (!levelMatches(n, obj)) throw new ErroFerramenta("O objeto não é do tipo registrado no AdsForge.");
      const moeda = async () => cred.moeda ?? (await graph<{ currency?: string }>(token, `act_${cred.fb}`, { params: { fields: "currency" }, appSecret, proxy: cred.proxy }).catch(() => ({}) as { currency?: string })).currency ?? null;
      await corpo({ ...c, obj, nivel: n, moeda });
    }, {
      onSuccess: async (a) => { if (a.id) await markAppUsed(db, a.id).catch(() => {}); },
      onFailure: async (a, e) => { if (!a.id) return; const { kind, message } = metaFailureReason(e); await markAppFailure(db, a.id, kind, message).catch(() => {}); },
    });
  } catch (e) {
    if (e instanceof ErroFerramenta) erro = e.message;
    else if (e instanceof MetaError) erro = erroMeta(e);
    else {
      console.error(`mcp ${acao}:`, sanitizeAppError(e instanceof Error ? e.message : String(e)));
      erro = "Não foi possível concluir a ação agora.";
    }
  }
  await registrar(ctx, acao, nivel, fbId, erro, { accountId: conta, ...detalhe });
  if (erro) throw new ErroFerramenta(erro);
}

const post = (a: Chamada, fbId: string, params: Record<string, unknown>) => graph(a.token, fbId, { method: "POST", params, appSecret: a.appSecret, proxy: a.proxy });

export async function mudarStatus(ctx: Contexto, fbId: string, status: "ACTIVE" | "PAUSED") {
  // campanhas de teste/aquecimento (0027) nascem e ficam pausadas: o assistente não as liga
  const recusa = (o: Objeto) => (status === "ACTIVE" && o.teste ? "Este objeto é de um lote de teste/aquecimento, que fica pausado: o assistente não o ativa." : null);
  await agir(ctx, "campanha.status", fbId, "status", recusa, async (a) => { await post(a, fbId, { status }); }, { status });
  return { id_facebook: fbId, status };
}

export async function alterarOrcamento(ctx: Contexto, fbId: string, tipo: BudgetKind, valor: number) {
  let minor = 0;
  await agir(ctx, "campanha.orcamento", fbId, "daily_budget,lifetime_budget", (o) => (o.nivel === "ad" ? "Só campanhas e conjuntos têm orçamento." : null), async (a) => {
    const u = budgetUpdate(a.obj as { daily_budget?: string; lifetime_budget?: string }, tipo, valor, await a.moeda());
    if (!u.ok) throw new ErroFerramenta(u.error);
    minor = u.minor;
    await post(a, fbId, { [u.field]: u.minor });
  }, { kind: tipo, amount: valor });
  return { id_facebook: fbId, tipo, valor, unidades_menores: minor };
}
