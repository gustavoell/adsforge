"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { loadCtx } from "@/lib/bulk/ctx";
import { expand, taxaFx, type ExpandCtx } from "@/lib/bulk/expand";
import { cambioDoDia } from "@/lib/bulk/fx";
import { verifyExistingCampaign } from "@/lib/bulk/existing";
import { novosPorPagina, verificarLimiteAnuncios } from "@/lib/bulk/limite-anuncios";
import { accountBlock, buildItemRows, formatBudget } from "@/lib/bulk/plan";
import { runPublish, type PublishStore } from "@/lib/bulk/publish";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { accountToken, withAccountTokenFallback } from "@/lib/meta/account-token";
import { ADS_VOLUME_FIELDS, type AdsVolumeRow } from "@/lib/meta/ads-volume";
import { mensagemCatalogo } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, listProductSets } from "@/lib/meta/catalogs";
import { gerarTextos, iaInputSchema, type IaResultado } from "@/lib/ia";
import { listLeadForms } from "@/lib/meta/leadgen";
import { supabaseStore } from "@/lib/meta/store";
import { tokenPrefix, urlMatchesAllowedDomains } from "@/lib/protecao";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { syncAndLog } from "@/lib/meta/run-sync";

// visualizador só lê; dono/gestor escrevem (o RLS reconfere)
const SEM_PERMISSAO = "Você não tem permissão para esta ação.";
async function getWriter() {
  const m = await requireMember();
  return m.role === "visualizador" ? null : m;
}

const issues = (e: z.ZodError) => [...new Set(e.issues.map((i) => i.message))].slice(0, 8);

// o rascunho guarda o que a tela mostra; o schema ainda exige o nome com campanha existente (o expand usa o dela) e confere limites de gasto que só valem em CBO
function paraValidar(c: Partial<BulkConfig>): Partial<BulkConfig> {
  if (!c || typeof c !== "object") return c; // lixo: o schema recusa
  const ex = c.existingCampaign, b = c.budget;
  return {
    ...c,
    ...(ex?.name && c.naming && !c.naming.campaign ? { naming: { ...c.naming, campaign: ex.name } } : {}),
    ...(b && (ex?.budgetMode ?? b.mode) !== "CBO" ? { budget: { ...b, adsetSpendMin: undefined, adsetSpendMax: undefined } } : {}),
  };
}

// Moeda Padrão e Fuso das Configurações do membro: o servidor grava no config (o que viesse do formulário é descartado).
// Retorna a mensagem de erro quando não dá para converter (nunca envia valor na moeda errada)
async function aplicarMembro(sb: Awaited<ReturnType<typeof createClient>>, userId: string, config: BulkConfig, ctx: ExpandCtx): Promise<string | null> {
  delete config.fx;
  delete config.fusoMembro;
  const { data, error } = await sb.from("member_settings").select("currency,timezone").eq("user_id", userId).maybeSingle();
  if (error) return "Não foi possível ler suas preferências de moeda e fuso. Tente de novo.";
  if (data?.timezone) config.fusoMembro = data.timezone;
  if (!data?.currency) return null;
  const rates = await cambioDoDia(data.currency, Object.values(ctx.accountCurrencies));
  if (!rates) return "Não foi possível obter o câmbio de hoje. Tente de novo.";
  config.fx = { from: data.currency, rates };
  return null;
}

// Revalida o perfil de proteção no servidor (nunca confia no prefixo vindo do rascunho) e alerta se a URL de destino estiver fora dos domínios autorizados.
async function aplicarProtecao(
  sb: Awaited<ReturnType<typeof createClient>>,
  config: BulkConfig,
): Promise<{ error?: string; warning?: string }> {
  if (!config.protection) return {};
  const semUrl = (config.objective === "OUTCOME_LEADS" && !!config.leadForm) || config.objective === "OUTCOME_APP_PROMOTION";
  if (semUrl) {
    delete config.protection;
    return {};
  }
  const { data, error } = await sb
    .from("landing_protections")
    .select("id,token,allowed_domains,anti_clone,anti_spy,active")
    .eq("id", config.protection.id)
    .maybeSingle();
  if (error) return { error: "Não foi possível validar o perfil de proteção selecionado." };
  if (!data || !data.active) return { error: "O perfil de proteção selecionado não existe ou está pausado." };
  const antiClone = config.protection.antiClone && !!data.anti_clone;
  const antiSpy = config.protection.antiSpy && !!data.anti_spy;
  if (!antiClone && !antiSpy) {
    delete config.protection;
    return {};
  }
  config.protection = {
    id: data.id,
    tokenPrefix: tokenPrefix(data.token),
    antiClone,
    antiSpy,
  };
  if (config.protection.antiClone) {
    const urls = [config.texts.url, ...config.accounts.map((a) => a.url ?? "")].filter((u) => u.trim().length > 0);
    const fora = urls.some((u) => !urlMatchesAllowedDomains(u, data.allowed_domains ?? []));
    if (fora) {
      return { warning: "Proteção Anti-Clone: o domínio da URL de destino não está na lista de domínios autorizados do perfil selecionado." };
    }
  }
  return {};
}

// ---------- rascunho ----------
const draftSchema = z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length < 500_000, "Rascunho grande demais");

export async function saveDraft(config: Partial<BulkConfig>, jobId?: string, opts?: { isWarmupTest?: boolean }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const p = draftSchema.safeParse(config);
  if (!p.success) return { ok: false, error: "Dados do rascunho inválidos." };
  const sb = await createClient();
  const name = `Lote ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`;
  const warmupPatch = opts?.isWarmupTest !== undefined ? { is_warmup_test: opts.isWarmupTest } : {};
  let id = jobId;
  let error: string | null = null;
  if (jobId) {
    // só rascunho; o RLS limita a criador ou dono
    const { data, error: e } = await sb.from("bulk_jobs").update({ config: p.data, ...warmupPatch }).eq("id", jobId).eq("status", "draft").is("deleted_at", null).select("id");
    if (e || !data?.length) error = "Não foi possível atualizar o rascunho.";
  } else {
    const { data, error: e } = await sb.from("bulk_jobs").insert({ name, config: p.data, status: "draft", created_by: me.userId, ...warmupPatch }).select("id").single();
    if (e || !data) error = "Não foi possível salvar o rascunho.";
    else id = data.id;
  }
  await logActivity({ action: "lote.rascunho", targetType: "bulk_job", targetId: id, result: error ? "erro" : "ok" });
  return error || !id ? { ok: false, error: error ?? "Falha ao salvar." } : { ok: true, id };
}

// ---------- prévia ----------
export type Preview =
  | { ok: true; totals: ReturnType<typeof expand>["totals"]; warnings: string[]; budgets: { id: string; name: string; label: string }[]; names: { level: string; name: string; account: string }[] }
  | { ok: false; errors: string[] };

export async function previewJob(config: Partial<BulkConfig>): Promise<Preview> {
  const me = await getWriter();
  if (!me) return { ok: false, errors: [SEM_PERMISSAO] };
  const p = bulkConfigSchema.safeParse(paraValidar(config));
  if (!p.success) return { ok: false, errors: issues(p.error) };
  try {
    const sb = await createClient();
    const ctx = await loadCtx(sb, p.data);
    // mesmas travas do publicar: conta permitida, conectada e ativa
    const { data: accts } = await sb.from("ad_accounts").select("id,name,connection_id,status,archived").in("id", p.data.accounts.map((a) => a.adAccountId));
    const problems = p.data.accounts.flatMap((a) => {
      const c = accts?.find((x) => x.id === a.adAccountId);
      const motivo = c ? accountBlock(c, canAct(me.role, a.adAccountId, me.allowedAccountIds)) : "Conta não encontrada";
      return motivo ? [`${c?.name ?? a.adAccountId}: ${motivo}.`] : [];
    });
    if (problems.length) return { ok: false, errors: problems.slice(0, 8) };
    const semMembro = await aplicarMembro(sb, me.userId, p.data, ctx);
    if (semMembro) return { ok: false, errors: [semMembro] };
    const prot = await aplicarProtecao(sb, p.data);
    if (prot.error) return { ok: false, errors: [prot.error] };
    const r = expand(p.data, ctx);
    const warnings = prot.warning ? [...r.warnings, prot.warning] : r.warnings;
    // o total está na Moeda Padrão do membro: cada conta mostra o convertido
    const moeda = (id: string) => ctx.accountCurrencies[id] ?? "BRL";
    return {
      ok: true, totals: r.totals, warnings,
      budgets: p.data.accounts.map((a) => ({ id: a.adAccountId, name: ctx.accountNames[a.adAccountId] ?? a.adAccountId, label: formatBudget(r.totals.budgetPerAccount * taxaFx(p.data.fx, moeda(a.adAccountId)), moeda(a.adAccountId)) })),
      names: r.items.map((i) => ({ level: i.level, name: i.name, account: ctx.accountNames[i.adAccountId] ?? i.adAccountId })),
    };
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : "Não foi possível gerar a prévia."] };
  }
}

// ---------- publicar ----------
export async function publishJob(jobId: string, confirm: { activateOnPublish: boolean; confirmActivate?: boolean; isWarmupTest?: boolean }): Promise<{ ok: true; avisos?: string[] } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const fail = async (error: string, detail?: unknown) => {
    await logActivity({ action: "lote.publicar", targetType: "bulk_job", targetId: jobId, result: "erro", detail: { error, detail } });
    return { ok: false as const, error };
  };
  if (!z.uuid().safeParse(jobId).success) return fail("Lote inválido.");
  if (confirm.activateOnPublish && confirm.confirmActivate !== true) return fail("Confirme a ativação ao publicar.");

  const sb = await createClient();
  const { data: job } = await sb.from("bulk_jobs").select("id,status,config").eq("id", jobId).is("deleted_at", null).maybeSingle();
  if (!job) return fail("Rascunho não encontrado.");
  if (job.status !== "draft") return fail("Este lote já foi publicado.");

  // o servidor revalida e recalcula tudo: nunca confia em lista de itens do cliente
  const p = bulkConfigSchema.safeParse(paraValidar({ ...(job.config as Partial<BulkConfig>), activateOnPublish: confirm.activateOnPublish }));
  if (!p.success) return fail(issues(p.error).join(" · "));
  const config = p.data;

  const ids = config.accounts.map((a) => a.adAccountId);
  for (const id of ids) if (!canAct(me.role, id, me.allowedAccountIds)) return fail("Você não tem permissão para criar campanhas em uma das contas selecionadas.");
  const { data: accts } = await sb.from("ad_accounts").select("id,name,connection_id,status,archived").in("id", ids);
  for (const id of ids) {
    const a = accts?.find((x) => x.id === id);
    const motivo = a ? accountBlock(a, true) : "Conta não encontrada";
    if (motivo) return fail(`${a?.name ?? id}: ${motivo}.`);
  }

  // campanha existente: confere na Meta, com o token desta conta, que ela pertence mesmo a ela
  if (config.existingCampaign) {
    const t = await accountToken(ids[0], me);
    if (typeof t === "string") return fail(t);
    const g = ((tk, p, o = {}) => graph(tk, p, { ...o, proxy: t.proxy })) as typeof graph;
    const erro = await verifyExistingCampaign(g, t.token, t.appSecret, t.fb, config.existingCampaign, config);
    if (erro) return fail(erro);
  }

  let rows: ReturnType<typeof buildItemRows> & { all: number };
  let limite: Awaited<ReturnType<typeof verificarLimiteAnuncios>>;
  try {
    const ctx = { ...(await loadCtx(sb, config)), jobId };
    const semMembro = await aplicarMembro(sb, me.userId, config, ctx);
    if (semMembro) return fail(semMembro);
    const prot = await aplicarProtecao(sb, config);
    if (prot.error) return fail(prot.error);
    const r = expand(config, ctx);
    rows = { all: r.items.length, ...buildItemRows(jobId, r.items) };
    limite = await verificarLimiteAnuncios({
      contas: ids.map((id) => ({ id, nome: accts?.find((x) => x.id === id)?.name ?? id })),
      novos: novosPorPagina(r.items),
      nomesPaginas: ctx.pageNames ?? {},
      lerVolume: (id) => lerVolumeAnuncios(id, me),
      contarPendentes: contarAnunciosNaFila,
      ativar: config.activateOnPublish,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Não foi possível montar os itens.");
  }
  if (limite.bloqueios.length) {
    const b = limite.bloqueios;
    return fail(b.slice(0, 8).join(" · ") + (b.length > 8 ? ` · e mais ${b.length - 8}` : ""));
  }

  // trava draft -> publishing, grava campanhas, conjuntos e anúncios, e só então enfileira
  const store: PublishStore = {
    lock: async (id) => {
      const { data } = await sb.from("bulk_jobs").update({ status: "publishing", publishing_at: new Date().toISOString() }).eq("id", id).eq("status", "draft").is("deleted_at", null).select("id");
      return !!data?.length;
    },
    // bulk_items só é gravado pelo servidor (service role), depois das checagens acima; sempre preso ao lote
    insert: async (r) => (await admin().from("bulk_items").insert(r)).error?.message ?? null,
    deleteItems: async (ids) => !(await admin().from("bulk_items").delete().eq("job_id", jobId).in("id", ids)).error,
    finish: async (id, total) => {
      // como na referência, a fila mostra o nome da (primeira) campanha no lugar de "Lote dd/mm"
      const nome = rows.campaign[0]?.name;
      // o schema tira o _ui (estado do formulário); sem ele o "Reutilizar configuração" abriria o Público no padrão
      const _ui = (job.config as { _ui?: unknown } | null)?._ui;
      const warmupPatch = confirm.isWarmupTest !== undefined ? { is_warmup_test: confirm.isWarmupTest } : {};
      const { data } = await sb.from("bulk_jobs").update({ config: { ...config, ...(_ui ? { _ui } : {}) }, status: "queued", total, ...(nome ? { name: nome } : {}), ...warmupPatch }).eq("id", id).eq("status", "publishing").select("id");
      return !!data?.length;
    },
    revert: async (id) => void (await sb.from("bulk_jobs").update({ status: "draft" }).eq("id", id).eq("status", "publishing")),
  };
  const res = await runPublish(store, jobId, rows, rows.all);
  if (!res.ok) return fail(res.error, res.detail);
  await logActivity({ action: "lote.publicar", targetType: "bulk_job", targetId: jobId, result: "ok", detail: { total: rows.all, contas: ids.length, ativar: config.activateOnPublish } });
  return limite.avisos.length ? { ok: true, avisos: limite.avisos } : { ok: true };
}

async function lerVolumeAnuncios(accountId: string, me: Parameters<typeof accountToken>[1]): Promise<AdsVolumeRow[] | string> {
  const t = await accountToken(accountId, me);
  if (typeof t === "string") return t;
  return withAccountTokenFallback(t, (cred) => graphPaged<AdsVolumeRow>(
    cred.token, `act_${t.fb.replace(/^act_/, "")}/ads_volume`,
    { show_breakdown_by_actor: true, fields: ADS_VOLUME_FIELDS, limit: 100 },
    { appSecret: cred.appSecret, proxy: cred.proxy },
  ));
}

// anúncios desta ferramenta que vão nascer ativos e ainda não existem na Meta (sem fb_id; pendentes ou em execução, de lotes que o
// worker vai processar), por página; os pausados não contam no limite. Conta de todas as contas porque o limite é da página.
// Só a contagem sai daqui, então o admin() não expõe linhas de outras contas
async function contarAnunciosNaFila(pageIds: string[]): Promise<Map<string, number>> {
  const db = admin();
  const out = new Map<string, number>();
  for (let i = 0; i < pageIds.length; i += 10) {
    await Promise.all(pageIds.slice(i, i + 10).map(async (p) => {
      const { count, error } = await db.from("bulk_items").select("id,bulk_jobs!inner(id)", { count: "exact", head: true })
        .eq("level", "ad").in("status", ["pending", "running"]).eq("payload->>pageId", p)
        .eq("payload->>status", "ACTIVE").is("fb_id", null)
        .neq("bulk_jobs.status", "canceled").is("bulk_jobs.deleted_at", null);
      if (error) throw new Error(error.message);
      out.set(p, count ?? 0);
    }));
  }
  return out;
}

// ---------- "Verificando tokens..." ao sair do passo 1 ----------
// só lê o banco: perfil marcado como vencido pela sincronização ou com token já expirado, só dos perfis das contas escolhidas
export async function verificarTokens(accountIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireMember();
  const ids = z.array(z.uuid()).max(100).safeParse(accountIds);
  if (!ids.success) return { ok: false, error: "Contas inválidas." };
  if (!ids.data.length) return { ok: true };
  const sb = await createClient();
  const { data: contas, error: e } = await sb.from("ad_accounts").select("connection_id").in("id", ids.data);
  if (e) return { ok: false, error: "Não foi possível verificar os tokens." };
  const conns = [...new Set((contas ?? []).map((a) => a.connection_id as string | null).filter((c): c is string => !!c))];
  if (!conns.length) return { ok: true };
  const { data, error } = await sb.from("connections").select("name,status,token_expires_at").in("id", conns);
  if (error) return { ok: false, error: "Não foi possível verificar os tokens." };
  const agora = Date.now();
  const vencidos = (data ?? []).filter((c) => c.status === "expired" || (!!c.token_expires_at && Date.parse(c.token_expires_at) <= agora));
  if (!vencidos.length) return { ok: true };
  return { ok: false, error: `${vencidos.length === 1 ? `Perfil “${vencidos[0].name}” vencido` : `${vencidos.length} perfis vencidos`}; reconecte em Perfis Facebook.` };
}

// ---------- buscas na Meta (token nunca sai do servidor) ----------
async function tokenOf(accountId: string): Promise<{ token: string; appSecret: string | undefined; fb: string; proxy: import("@/lib/proxy/types").ProxyConfig | null } | string> {
  const me = await getWriter();
  if (!me) return SEM_PERMISSAO;
  if (!z.uuid().safeParse(accountId).success) return "Selecione uma conta antes de buscar.";
  const t = await accountToken(accountId, me);
  return typeof t === "string" ? t : { token: t.token, appSecret: t.appSecret, fb: t.fb, proxy: t.proxy };
}

const erroMeta = (e: unknown) =>
  e instanceof MetaError ? (e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook." : e.kind === "rate_limit" ? "A Meta limitou as buscas; aguarde um instante." : "A Meta recusou a busca.") : "Falha ao buscar na Meta.";

// country: só em locais (código do país); title: título completo do item na lista de locais (name fica para a ficha);
// subtype: só em públicos (LOOKALIKE = semelhante)
export type Found = { key: string; name: string; title?: string; detail?: string; country?: string; subtype?: string };
type SearchResult = { ok: true; results: Found[] } | { ok: false; error: string };

// como na referência: 30 resultados com bairros (sem ficha: o tipo não existe no Geo); cidade "Nome, Estado - País", estado "Nome, País"
export async function searchGeo(accountId: string, q: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const query = q.trim().slice(0, 80);
  if (query.length < 2) return { ok: true, results: [] };
  try {
    const buscar = (tipos: string[]) => graph<{ data: { key: string; name: string; type: string; country_code?: string; country_name?: string; region?: string }[] }>(t.token, "search", {
      params: { type: "adgeolocation", q: query, location_types: tipos, limit: 30 }, appSecret: t.appSecret, proxy: t.proxy,
    });
    // a doc da busca não lista "neighborhood": se a Meta recusar o tipo, a busca segue sem bairros
    const r = await buscar(["country", "region", "city", "neighborhood"]).catch((e) => (e instanceof MetaError && e.kind === "invalid" ? buscar(["country", "region", "city"]) : Promise.reject(e)));
    return {
      ok: true, results: (r.data ?? []).map((g) => {
        const name = g.type === "city" && g.region ? `${g.name}, ${g.region}` : g.name;
        // bairro só com o nome, como na referência
        const title = !g.country_name || g.type === "country" || g.type === "neighborhood" ? name : g.type === "region" ? `${name}, ${g.country_name}` : `${name} - ${g.country_name}`;
        const detail = g.type === "country" ? "País" : g.type === "region" ? "Região" : g.type === "city" ? "Cidade" : `📌 ${g.type}`;
        return { key: `${g.type}:${g.key}`, name, title, detail, ...(g.country_code ? { country: g.country_code } : {}) };
      }),
    };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// tamanho do público como na referência: "1083.8M - 1274.5M pessoas", "850K - 1.0M pessoas"
const pessoas = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}K` : String(n));

export async function searchInterests(accountId: string, q: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const query = q.trim().slice(0, 80);
  if (query.length < 2) return { ok: true, results: [] };
  try {
    const r = await graph<{ data: { id: string; name: string; topic?: string; audience_size_lower_bound?: number; audience_size_upper_bound?: number }[] }>(t.token, "search", { params: { type: "adinterest", q: query, limit: 50 }, appSecret: t.appSecret, proxy: t.proxy });
    return {
      ok: true, results: (r.data ?? []).map((i) => {
        const [lo, hi] = [i.audience_size_lower_bound, i.audience_size_upper_bound];
        return { key: i.id, name: i.name, detail: typeof lo === "number" && typeof hi === "number" && hi > 0 ? `${pessoas(lo)} - ${pessoas(hi)} pessoas` : i.topic };
      }),
    };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// vazio = todos os idiomas em pt-BR, em ordem alfabética (a tela pede uma vez e filtra no navegador; "q=" com limite alto é o
// jeito documentado de listar todos); 1 letra não busca; 2+ letras busca na Meta (só quando a lista completa não veio)
export async function searchLocales(accountId: string, q: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const query = q.trim().slice(0, 80);
  if (query.length === 1) return { ok: true, results: [] };
  try {
    const r = await graph<{ data: { key: number; name: string }[] }>(t.token, "search", { params: query ? { type: "adlocale", q: query, limit: 12 } : { type: "adlocale", q: "", limit: 1000, locale: "pt_BR" }, appSecret: t.appSecret, proxy: t.proxy });
    const results = (r.data ?? []).map((l) => ({ key: String(l.key), name: l.name }));
    return { ok: true, results: query ? results : results.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// comportamentos da Meta: a lista é fixa (algumas centenas), então filtra pelo nome ou pela descrição aqui, com 2+ letras,
// como a referência ("trav" acha "Commuters" pela descrição)
export async function searchBehaviors(accountId: string, q: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const query = q.trim().slice(0, 80).toLowerCase();
  if (query.length < 2) return { ok: true, results: [] };
  try {
    const r = await graph<{ data: { id: string; name: string; description?: string; audience_size_lower_bound?: number; audience_size_upper_bound?: number }[] }>(t.token, "search", {
      params: { type: "adTargetingCategory", class: "behaviors", fields: "id,name,description,audience_size_lower_bound,audience_size_upper_bound", limit: 1000 }, appSecret: t.appSecret, proxy: t.proxy,
    });
    return {
      ok: true, results: (r.data ?? []).filter((b) => b.name.toLowerCase().includes(query) || b.description?.toLowerCase().includes(query)).map((b) => {
        const [lo, hi] = [b.audience_size_lower_bound, b.audience_size_upper_bound];
        return { key: String(b.id), name: b.name, ...(typeof lo === "number" && typeof hi === "number" && hi > 0 ? { detail: `${pessoas(lo)} - ${pessoas(hi)} pessoas` } : {}) };
      }),
    };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// sugestão da Meta para beneficiário/pagador (DSA); só leitura, então basta poder ver a conta
export async function sugerirDsa(accountId: string): Promise<{ ok: true; value: string } | { ok: false; error: string }> {
  const me = await requireMember(); // fora do try: redirect() não pode ser engolido
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Selecione uma conta antes de pedir a sugestão." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: SEM_PERMISSAO };
  const t = await accountToken(accountId, me, false);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data?: { recommendations?: string[] }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/dsa_recommendations`, { appSecret: t.appSecret, proxy: t.proxy });
    const value = (r.data ?? []).flatMap((d) => d.recommendations ?? []).map((s) => String(s).trim()).find(Boolean)?.slice(0, 512);
    return value ? { ok: true, value } : { ok: false, error: "A Meta não tem sugestão para esta conta; preencha à mão." };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// subtype separa os semelhantes; o tamanho vai embaixo do nome ("~121K pessoas"), como na referência (a Meta manda -1 quando não sabe)
export async function listAudiences(accountId: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data: { id: string; name: string; subtype?: string; approximate_count_lower_bound?: number }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/customaudiences`, { params: { fields: "id,name,subtype,approximate_count_lower_bound", limit: 100 }, appSecret: t.appSecret, proxy: t.proxy });
    return { ok: true, results: (r.data ?? []).map((a) => ({ key: a.id, name: a.name, subtype: a.subtype, ...((a.approximate_count_lower_bound ?? 0) > 0 ? { detail: `~${pessoas(a.approximate_count_lower_bound!)} pessoas` } : {}) })) };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// re-sincroniza só os pixels desta conta (dono/gestor com a conta liberada, via accountToken)
export async function recarregarPixels(accountId: string): Promise<{ ok: true; pixels: { fbPixelId: string; name: string }[] } | { ok: false; error: string }> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const falha = async (error: string) => {
    await logActivity({ action: "conta.pixels", targetType: "ad_account", targetId: accountId, result: "erro", detail: { error } });
    return { ok: false as const, error };
  };
  let pixels: { fbPixelId: string; name: string }[];
  try {
    const r = await graph<{ data: { id: string; name?: string }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/adspixels`, { params: { fields: "id,name", limit: 100 }, appSecret: t.appSecret, proxy: t.proxy });
    pixels = (r.data ?? []).map((p) => ({ fbPixelId: p.id, name: p.name ?? p.id }));
  } catch (e) {
    return falha(erroMeta(e));
  }
  try {
    await supabaseStore().savePixels(pixels.map((p) => ({ fb_account_id: t.fb, fb_pixel_id: p.fbPixelId, name: p.name })));
  } catch {
    return falha("Não foi possível salvar os pixels; tente de novo.");
  }
  await logActivity({ action: "conta.pixels", targetType: "ad_account", targetId: accountId, result: "ok", detail: { total: pixels.length } });
  return { ok: true, pixels };
}

// ---------- campanha existente / sincronizar ----------
export type ExistingCampaign = { id: string; name: string; objective: string; status: string; budgetMode: "CBO" | "ABO"; bidStrategy?: string; lifetime: boolean };

export async function listExistingCampaigns(accountId: string): Promise<{ ok: true; campaigns: ExistingCampaign[] } | { ok: false; error: string }> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data: { id: string; name: string; objective: string; status: string; daily_budget?: string; lifetime_budget?: string; bid_strategy?: string }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/campaigns`, {
      params: { fields: "id,name,objective,status,daily_budget,lifetime_budget,bid_strategy", limit: 200, effective_status: ["ACTIVE", "PAUSED"] }, appSecret: t.appSecret, proxy: t.proxy,
    });
    return { ok: true, campaigns: (r.data ?? []).map((c) => ({ id: c.id, name: c.name, objective: c.objective, status: c.status, budgetMode: Number(c.daily_budget) || Number(c.lifetime_budget) ? "CBO" : "ABO", bidStrategy: c.bid_strategy, lifetime: Number(c.lifetime_budget) > 0 })) };
  } catch (e) { return { ok: false, error: erroMeta(e) }; }
}

// sincroniza as conexões das contas escolhidas (só as que o membro pode operar); o RLS limita a leitura das contas
export async function sincronizarContas(accountIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: SEM_PERMISSAO };
  const ids = accountIds.filter((i) => z.uuid().safeParse(i).success && canAct(me.role, i, me.allowedAccountIds));
  if (!ids.length) return { ok: false, error: "Selecione contas que você pode operar para sincronizar." };
  const { data } = await (await createClient()).from("ad_accounts").select("connection_id").in("id", ids);
  // supabase-js preenche com null as chaves ausentes de linhas de formato misto; por isso o filtro
  const conns = [...new Set((data ?? []).map((a) => a.connection_id as string | null).filter((c): c is string => !!c))];
  if (!conns.length) return { ok: false, error: "As contas escolhidas não têm perfil conectado." };
  const erros: string[] = [];
  for (const c of conns) { const e = await syncAndLog(c); if (e) erros.push(e); }
  await logActivity({ action: "conta.sincronizar_criador", targetType: "ad_account", targetId: ids.join(",").slice(0, 200), result: erros.length ? "erro" : "ok", detail: { contas: ids.length, conexoes: conns.length, erros: erros.length } });
  return erros.length ? { ok: false, error: `${erros.length} de ${conns.length} perfis falharam: ${erros[0]}` } : { ok: true };
}

// ---------- formulário instantâneo (Leads) ----------
// formulários da página escolhida para a conta; a página tem de ser da mesma conexão da conta (o token é o dela)
export async function listarFormularios(accountId: string, pageId: string): Promise<{ ok: true; forms: { id: string; name: string }[] } | { ok: false; error: string }> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  if (!/^\d{1,25}$/.test(pageId)) return { ok: false, error: "Selecione a página antes." };
  const sb = await createClient();
  const { data: conta } = await sb.from("ad_accounts").select("connection_id").eq("id", accountId).maybeSingle();
  const { data: pg } = conta?.connection_id ? await sb.from("pages").select("id").eq("fb_page_id", pageId).eq("connection_id", conta.connection_id).limit(1) : { data: null };
  if (!pg?.length) return { ok: false, error: "Esta página não é do perfil desta conta." };
  try {
    const g = ((tk, p, o = {}) => graph(tk, p, { ...o, proxy: t.proxy })) as typeof graph;
    return { ok: true, forms: (await listLeadForms(t.token, t.appSecret, pageId, g)).map((f) => ({ id: f.id, name: f.name })) };
  } catch (e) {
    return { ok: false, error: e instanceof MetaError && e.kind === "permission" ? `Sem acesso aos formulários desta página: ${e.userMessage}` : erroMeta(e) };
  }
}

// ---------- catálogo (Vendas com catálogo) ----------
// catálogos das BMs do perfil da conta (as mesmas funções da tela Catálogo); só quem pode criar nesta conta
async function authDaConta(accountId: string) {
  const me = await getWriter();
  if (!me) return SEM_PERMISSAO;
  if (!z.uuid().safeParse(accountId).success || !canAct(me.role, accountId, me.allowedAccountIds)) return "Selecione uma conta que você pode operar.";
  const { data } = await (await createClient()).from("ad_accounts").select("connection_id").eq("id", accountId).maybeSingle();
  const a = data?.connection_id ? await connectionAuth(data.connection_id) : null;
  return a ?? "A conta não tem conexão.";
}

export async function listarCatalogos(accountId: string): Promise<{ ok: true; catalogs: { id: string; name: string; bm: string }[]; avisos: string[] } | { ok: false; error: string }> {
  const a = await authDaConta(accountId);
  if (typeof a === "string") return { ok: false, error: a };
  try {
    const avisos: string[] = [];
    const bms = await listBusinesses(a);
    const listas = await Promise.all(bms.map((b) => listCatalogs(a, b).catch((e) => { avisos.push(`${b.name}: ${mensagemCatalogo(e)}`); return []; })));
    return { ok: true, avisos, catalogs: listas.flat().map((c) => ({ id: c.id, name: c.name, bm: c.bmName })).sort((x, y) => x.name.localeCompare(y.name)) };
  } catch (e) { return { ok: false, error: mensagemCatalogo(e) }; }
}

export async function listarConjuntosProdutos(accountId: string, catalogId: string): Promise<{ ok: true; sets: { id: string; name: string; products: number | null }[] } | { ok: false; error: string }> {
  if (!/^\d{1,25}$/.test(catalogId)) return { ok: false, error: "Escolha o catálogo." };
  const a = await authDaConta(accountId);
  if (typeof a === "string") return { ok: false, error: a };
  try {
    return { ok: true, sets: (await listProductSets(a, catalogId)).map((s) => ({ id: s.id, name: s.name ?? s.id, products: s.product_count ?? null })) };
  } catch (e) { return { ok: false, error: mensagemCatalogo(e) }; }
}

// ---------- "Gerar com IA" ----------
// só no servidor: a chave da Anthropic não vai ao navegador; entradas limitadas antes de chamar a API
export async function gerarTextosIA(input: unknown): Promise<IaResultado> {
  if (!(await getWriter())) return { ok: false, error: SEM_PERMISSAO };
  const p = iaInputSchema.safeParse(input);
  if (!p.success) return { ok: false, error: issues(p.error).join(" ") };
  return gerarTextos(p.data);
}
