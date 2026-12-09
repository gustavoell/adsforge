"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graph, MetaError } from "@/lib/meta/client";
import { budgetUpdate, copyBlock, LEVEL_FIELD, levelMatches, type BudgetKind } from "@/lib/meta/manage";
import { MASSA_MAX, novoOrcamento, resumoMassa, type AcaoMassa, type AjusteOrcamento, type ResultadoItem } from "./massa";

type R = { ok: true } | { ok: false; error: string };
type Level = "campaign" | "adset" | "ad";
const levelSchema = z.enum(["campaign", "adset", "ad"]);
const fbIdSchema = z.string().regex(/^\d{5,25}$/, "Objeto inválido.");

const ERRO_AUTH = "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook.";
const ERRO_LIMITE = "A Meta limitou as chamadas; aguarde um instante.";
const erro = (e: unknown) =>
  e instanceof MetaError
    ? e.kind === "auth" ? ERRO_AUTH
      : e.kind === "rate_limit" ? ERRO_LIMITE
      : e.kind === "temporary" ? "A Meta não respondeu direito; confira no Gerenciador antes de repetir."
      : e.userMessage
    : "Falha ao falar com a Meta.";

// Confere permissão (canAct na conta), usa o token da conexão e garante que o objeto pertence à conta informada
// (o cliente só informa o id da conta; a Meta diz de quem é o objeto).
async function act(
  action: string, accountId: string, level: Level, fbId: string, fields: string,
  body: (c: { token: string; appSecret: string | undefined; proxy: import("@/lib/proxy/types").ProxyConfig | null; currency: string | null; obj: Record<string, any> }) => Promise<string | null>, // eslint-disable-line @typescript-eslint/no-explicit-any
  detail?: Record<string, unknown>,
): Promise<R> {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  let error: string | null = null;
  try {
    const ids = z.object({ a: z.uuid(), l: levelSchema, f: fbIdSchema }).safeParse({ a: accountId, l: level, f: fbId });
    if (me.role === "visualizador") error = "Você não tem permissão para esta ação.";
    else if (!ids.success) error = "Objeto inválido.";
    else {
      const t = await accountToken(accountId, me);
      if (typeof t === "string") error = t;
      else {
        // o campo do nível só existe no tipo certo de nó: não deixa tratar uma campanha como anúncio
        const obj = await graph<Record<string, any>>(t.token, fbId, { params: { fields: `account_id,${LEVEL_FIELD[level]},${fields}` }, appSecret: t.appSecret, proxy: t.proxy }); // eslint-disable-line @typescript-eslint/no-explicit-any
        const fb = t.fb.replace(/^act_/, "");
        if (String(obj.account_id) !== fb) error = "Este objeto não pertence à conta selecionada.";
        else if (!levelMatches(level, obj)) error = "O objeto não é do tipo informado.";
        else {
          // moeda do cadastro; se faltar, pergunta à Meta; sem moeda não mexe em orçamento
          const currency = t.currency ?? (await graph<{ currency?: string }>(t.token, `act_${fb}`, { params: { fields: "currency" }, appSecret: t.appSecret, proxy: t.proxy }).catch(() => ({}) as { currency?: string })).currency ?? null;
          error = await body({ token: t.token, appSecret: t.appSecret, proxy: t.proxy, currency, obj });
        }
      }
    }
  } catch (e) {
    error = erro(e);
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
    // cópia síncrona só aguenta poucos filhos: conta conjuntos + anúncios antes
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

async function ajustarOrcamento(accountId: string, level: Level, fbId: string, ajuste: AjusteOrcamento): Promise<R> {
  if (level === "ad") return { ok: false, error: "Só campanhas e conjuntos têm orçamento." };
  return act("campanha.orcamento", accountId, level, fbId, "daily_budget,lifetime_budget", async ({ token, appSecret, proxy, currency, obj }) => {
    const u = novoOrcamento(obj, ajuste, currency);
    if (!u.ok) return u.error;
    await graph(token, fbId, { method: "POST", params: { [u.field]: u.minor }, appSecret, proxy });
    return null;
  }, { ...ajuste, massa: true });
}

const massaSchema = z.object({
  acao: z.enum(["pausar", "ativar", "orcamento", "duplicar", "excluir"]),
  itens: z.array(z.object({ accountId: z.uuid(), id: fbIdSchema, nivel: levelSchema })).min(1).max(MASSA_MAX),
  confirmar: z.boolean().optional(),
  orcamento: z.discriminatedUnion("modo", [
    z.object({ modo: z.literal("valor"), valor: z.number().min(1).max(1e9) }),
    z.object({ modo: z.literal("percentual"), percentual: z.number().min(-90).max(1000).refine((p) => p !== 0) }),
  ]).optional(),
});

type Item = z.infer<typeof massaSchema>["itens"][number];

function executar(acao: AcaoMassa, it: Item, ajuste: AjusteOrcamento | undefined): Promise<R> {
  switch (acao) {
    case "pausar": return setStatus(it.accountId, it.nivel, it.id, "PAUSED");
    case "ativar": return setStatus(it.accountId, it.nivel, it.id, "ACTIVE");
    case "excluir": return deleteObject(it.accountId, it.nivel, it.id);
    case "duplicar": return it.nivel === "campaign" ? duplicateCampaign(it.accountId, it.id) : Promise.resolve({ ok: false, error: "Só campanhas podem ser duplicadas." });
    case "orcamento": return ajustarOrcamento(it.accountId, it.nivel, it.id, ajuste!);
  }
}

// Uma action por lote: valida tudo antes, recusa só os itens de contas sem canAct e roda um item por vez
// (o ritmo por token e o recuo ficam no cliente da Graph API). Os itens executados são registrados pela action
// individual; os recusados ou interrompidos entram só no resumo do lote.
export async function acaoEmMassa(input: {
  acao: AcaoMassa; itens: { accountId: string; id: string; nivel: Level }[]; confirmar?: boolean; orcamento?: AjusteOrcamento;
}): Promise<{ ok: true; resultados: ResultadoItem[] } | { ok: false; error: string }> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  const p = massaSchema.safeParse(input);
  if (!p.success) return { ok: false, error: Array.isArray(input?.itens) && input.itens.length > MASSA_MAX ? `Selecione no máximo ${MASSA_MAX} itens por vez.` : "Seleção inválida." };
  const { acao, confirmar, orcamento } = p.data;
  if (acao === "ativar" && confirmar !== true) return { ok: false, error: "Confirme a ativação: os itens voltam a gastar orçamento." };
  if (acao === "orcamento" && !orcamento) return { ok: false, error: "Informe o novo orçamento." };

  const chave = (it: Item) => `${it.accountId}:${it.id}`;
  const itens = [...new Map(p.data.itens.map((it) => [chave(it), it])).values()];
  const porConta = new Map<string, Item[]>();
  for (const it of itens) porConta.set(it.accountId, [...(porConta.get(it.accountId) ?? []), it]);
  const porChave = new Map<string, ResultadoItem>();
  for (const [accountId, grupo] of porConta) {
    // token vencido ou limite da Meta valem para a conta inteira: insistir só aprofunda o bloqueio
    let parada: string | null = canAct(me.role, accountId, me.allowedAccountIds) ? null : "Sem permissão nesta conta.";
    for (const it of grupo) {
      const r: R = parada ? { ok: false, error: parada } : await executar(acao, it, orcamento);
      if (!r.ok && (r.error === ERRO_AUTH || r.error === ERRO_LIMITE)) parada = `Não executado: ${r.error}`;
      porChave.set(chave(it), r.ok ? { id: it.id, ok: true } : { id: it.id, ok: false, erro: r.error });
    }
  }
  const resultados = itens.map((it) => porChave.get(chave(it))!);
  const { ok, falhas } = resumoMassa(resultados);
  await logActivity({ action: "campanha.massa", targetType: "lote", result: falhas ? "erro" : "ok", detail: { acao, total: resultados.length, ok, falhas, ...(orcamento ? { orcamento } : {}) } });
  return { ok: true, resultados };
}
