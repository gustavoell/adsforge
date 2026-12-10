"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { loadCtx } from "@/lib/bulk/ctx";
import { expand, fxRate, type ExpandCtx } from "@/lib/bulk/expand";
import { dailyFxRates } from "@/lib/bulk/fx";
import { verifyExistingCampaign } from "@/lib/bulk/existing";
import { newAdsPerPage, checkAdLimits } from "@/lib/bulk/ad-limit";
import { accountBlock, buildItemRows, formatBudget } from "@/lib/bulk/plan";
import { runPublish, type PublishStore } from "@/lib/bulk/publish";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { accountToken, withAccountTokenFallback } from "@/lib/meta/account-token";
import { ADS_VOLUME_FIELDS, type AdsVolumeRow } from "@/lib/meta/ads-volume";
import { catalogErrorMessage } from "@/lib/meta/catalog-rules";
import { connectionAuth, listBusinesses, listCatalogs, listProductSets } from "@/lib/meta/catalogs";
import { generateTexts, aiInputSchema, type AiResult } from "@/lib/ai";
import { listLeadForms } from "@/lib/meta/leadgen";
import { supabaseStore } from "@/lib/meta/store";
import { tokenPrefix, urlMatchesAllowedDomains } from "@/lib/protection";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { syncAndLog } from "@/lib/meta/run-sync";

// viewer only reads; owner/manager write (RLS double-checks)
const NO_PERMISSION = "Você não tem permissão para esta ação.";
async function getWriter() {
  const m = await requireMember();
  return m.role === "visualizador" ? null : m;
}

const issues = (e: z.ZodError) => [...new Set(e.issues.map((i) => i.message))].slice(0, 8);

// the draft stores what the screen shows; the schema still requires the name with an existing campaign (expand uses its own) and checks spend limits that only apply in CBO
function forValidation(c: Partial<BulkConfig>): Partial<BulkConfig> {
  if (!c || typeof c !== "object") return c; // garbage: the schema rejects it
  const ex = c.existingCampaign, b = c.budget;
  return {
    ...c,
    ...(ex?.name && c.naming && !c.naming.campaign ? { naming: { ...c.naming, campaign: ex.name } } : {}),
    ...(b && (ex?.budgetMode ?? b.mode) !== "CBO" ? { budget: { ...b, adsetSpendMin: undefined, adsetSpendMax: undefined } } : {}),
  };
}

// Default Currency and Timezone from the member's Settings: the server writes them into the config (whatever came from the form is discarded).
// Returns the error message when conversion isn't possible (never sends a value in the wrong currency)
async function applyMemberSettings(sb: Awaited<ReturnType<typeof createClient>>, userId: string, config: BulkConfig, ctx: ExpandCtx): Promise<string | null> {
  delete config.fx;
  delete config.fusoMembro;
  const { data, error } = await sb.from("member_settings").select("currency,timezone").eq("user_id", userId).maybeSingle();
  if (error) return "Não foi possível ler suas preferências de moeda e fuso. Tente de novo.";
  if (data?.timezone) config.fusoMembro = data.timezone;
  if (!data?.currency) return null;
  const rates = await dailyFxRates(data.currency, Object.values(ctx.accountCurrencies));
  if (!rates) return "Não foi possível obter o câmbio de hoje. Tente de novo.";
  config.fx = { from: data.currency, rates };
  return null;
}

// Revalidates the protection profile on the server (never trusts the prefix coming from the draft) and warns if the destination URL is outside the allowed domains.
async function applyProtection(
  sb: Awaited<ReturnType<typeof createClient>>,
  config: BulkConfig,
): Promise<{ error?: string; warning?: string }> {
  if (!config.protection) return {};
  const noUrl = (config.objective === "OUTCOME_LEADS" && !!config.leadForm) || config.objective === "OUTCOME_APP_PROMOTION";
  if (noUrl) {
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
    const outside = urls.some((u) => !urlMatchesAllowedDomains(u, data.allowed_domains ?? []));
    if (outside) {
      return { warning: "Proteção Anti-Clone: o domínio da URL de destino não está na lista de domínios autorizados do perfil selecionado." };
    }
  }
  return {};
}

// ---------- draft ----------
const draftSchema = z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length < 500_000, "Rascunho grande demais");

export async function saveDraft(config: Partial<BulkConfig>, jobId?: string, opts?: { isWarmupTest?: boolean }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const p = draftSchema.safeParse(config);
  if (!p.success) return { ok: false, error: "Dados do rascunho inválidos." };
  const sb = await createClient();
  const name = `Lote ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`;
  const warmupPatch = opts?.isWarmupTest !== undefined ? { is_warmup_test: opts.isWarmupTest } : {};
  let id = jobId;
  let error: string | null = null;
  if (jobId) {
    // drafts only; RLS limits it to the creator or owner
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

// ---------- preview ----------
export type Preview =
  | { ok: true; totals: ReturnType<typeof expand>["totals"]; warnings: string[]; budgets: { id: string; name: string; label: string }[]; names: { level: string; name: string; account: string }[] }
  | { ok: false; errors: string[] };

export async function previewJob(config: Partial<BulkConfig>): Promise<Preview> {
  const me = await getWriter();
  if (!me) return { ok: false, errors: [NO_PERMISSION] };
  const p = bulkConfigSchema.safeParse(forValidation(config));
  if (!p.success) return { ok: false, errors: issues(p.error) };
  try {
    const sb = await createClient();
    const ctx = await loadCtx(sb, p.data);
    // same locks as publishing: account allowed, connected and active
    const { data: accts } = await sb.from("ad_accounts").select("id,name,connection_id,status,archived").in("id", p.data.accounts.map((a) => a.adAccountId));
    const problems = p.data.accounts.flatMap((a) => {
      const c = accts?.find((x) => x.id === a.adAccountId);
      const reason = c ? accountBlock(c, canAct(me.role, a.adAccountId, me.allowedAccountIds)) : "Conta não encontrada";
      return reason ? [`${c?.name ?? a.adAccountId}: ${reason}.`] : [];
    });
    if (problems.length) return { ok: false, errors: problems.slice(0, 8) };
    const memberError = await applyMemberSettings(sb, me.userId, p.data, ctx);
    if (memberError) return { ok: false, errors: [memberError] };
    const prot = await applyProtection(sb, p.data);
    if (prot.error) return { ok: false, errors: [prot.error] };
    const r = expand(p.data, ctx);
    const warnings = prot.warning ? [...r.warnings, prot.warning] : r.warnings;
    // the total is in the member's Default Currency: each account shows the converted amount
    const currencyOf = (id: string) => ctx.accountCurrencies[id] ?? "BRL";
    return {
      ok: true, totals: r.totals, warnings,
      budgets: p.data.accounts.map((a) => ({ id: a.adAccountId, name: ctx.accountNames[a.adAccountId] ?? a.adAccountId, label: formatBudget(r.totals.budgetPerAccount * fxRate(p.data.fx, currencyOf(a.adAccountId)), currencyOf(a.adAccountId)) })),
      names: r.items.map((i) => ({ level: i.level, name: i.name, account: ctx.accountNames[i.adAccountId] ?? i.adAccountId })),
    };
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : "Não foi possível gerar a prévia."] };
  }
}

// ---------- publish ----------
export async function publishJob(jobId: string, confirm: { activateOnPublish: boolean; confirmActivate?: boolean; isWarmupTest?: boolean }): Promise<{ ok: true; notices?: string[] } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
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

  // the server revalidates and recomputes everything: never trusts an item list from the client
  const p = bulkConfigSchema.safeParse(forValidation({ ...(job.config as Partial<BulkConfig>), activateOnPublish: confirm.activateOnPublish }));
  if (!p.success) return fail(issues(p.error).join(" · "));
  const config = p.data;

  const ids = config.accounts.map((a) => a.adAccountId);
  for (const id of ids) if (!canAct(me.role, id, me.allowedAccountIds)) return fail("Você não tem permissão para criar campanhas em uma das contas selecionadas.");
  const { data: accts } = await sb.from("ad_accounts").select("id,name,connection_id,status,archived").in("id", ids);
  for (const id of ids) {
    const a = accts?.find((x) => x.id === id);
    const reason = a ? accountBlock(a, true) : "Conta não encontrada";
    if (reason) return fail(`${a?.name ?? id}: ${reason}.`);
  }

  // existing campaign: checks on Meta, with this account's token, that it really belongs to it
  if (config.existingCampaign) {
    const t = await accountToken(ids[0], me);
    if (typeof t === "string") return fail(t);
    const g = ((tk, p, o = {}) => graph(tk, p, { ...o, proxy: t.proxy })) as typeof graph;
    const existingError = await verifyExistingCampaign(g, t.token, t.appSecret, t.fb, config.existingCampaign, config);
    if (existingError) return fail(existingError);
  }

  let rows: ReturnType<typeof buildItemRows> & { all: number };
  let limits: Awaited<ReturnType<typeof checkAdLimits>>;
  try {
    const ctx = { ...(await loadCtx(sb, config)), jobId };
    const memberError = await applyMemberSettings(sb, me.userId, config, ctx);
    if (memberError) return fail(memberError);
    const prot = await applyProtection(sb, config);
    if (prot.error) return fail(prot.error);
    const r = expand(config, ctx);
    rows = { all: r.items.length, ...buildItemRows(jobId, r.items) };
    limits = await checkAdLimits({
      accounts: ids.map((id) => ({ id, name: accts?.find((x) => x.id === id)?.name ?? id })),
      newAds: newAdsPerPage(r.items),
      pageNames: ctx.pageNames ?? {},
      readVolume: (id) => readAdsVolume(id, me),
      countPending: countQueuedAds,
      activate: config.activateOnPublish,
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Não foi possível montar os itens.");
  }
  if (limits.blocks.length) {
    const b = limits.blocks;
    return fail(b.slice(0, 8).join(" · ") + (b.length > 8 ? ` · e mais ${b.length - 8}` : ""));
  }

  // locks draft -> publishing, writes campaigns, ad sets and ads, and only then enqueues
  const store: PublishStore = {
    lock: async (id) => {
      const { data } = await sb.from("bulk_jobs").update({ status: "publishing", publishing_at: new Date().toISOString() }).eq("id", id).eq("status", "draft").is("deleted_at", null).select("id");
      return !!data?.length;
    },
    // bulk_items is only written by the server (service role), after the checks above; always bound to the job
    insert: async (r) => (await admin().from("bulk_items").insert(r)).error?.message ?? null,
    deleteItems: async (ids) => !(await admin().from("bulk_items").delete().eq("job_id", jobId).in("id", ids)).error,
    finish: async (id, total) => {
      // like the reference, the queue shows the (first) campaign's name instead of "Lote dd/mm"
      const campaignName = rows.campaign[0]?.name;
      // the schema strips _ui (form state); without it "Reutilizar configuração" would open the Audience with the defaults
      const _ui = (job.config as { _ui?: unknown } | null)?._ui;
      const warmupPatch = confirm.isWarmupTest !== undefined ? { is_warmup_test: confirm.isWarmupTest } : {};
      const { data } = await sb.from("bulk_jobs").update({ config: { ...config, ...(_ui ? { _ui } : {}) }, status: "queued", total, ...(campaignName ? { name: campaignName } : {}), ...warmupPatch }).eq("id", id).eq("status", "publishing").select("id");
      return !!data?.length;
    },
    revert: async (id) => void (await sb.from("bulk_jobs").update({ status: "draft" }).eq("id", id).eq("status", "publishing")),
  };
  const res = await runPublish(store, jobId, rows, rows.all);
  if (!res.ok) return fail(res.error, res.detail);
  await logActivity({ action: "lote.publicar", targetType: "bulk_job", targetId: jobId, result: "ok", detail: { total: rows.all, contas: ids.length, ativar: config.activateOnPublish } });
  return limits.warnings.length ? { ok: true, notices: limits.warnings } : { ok: true };
}

async function readAdsVolume(accountId: string, me: Parameters<typeof accountToken>[1]): Promise<AdsVolumeRow[] | string> {
  const t = await accountToken(accountId, me);
  if (typeof t === "string") return t;
  return withAccountTokenFallback(t, (cred) => graphPaged<AdsVolumeRow>(
    cred.token, `act_${t.fb.replace(/^act_/, "")}/ads_volume`,
    { show_breakdown_by_actor: true, fields: ADS_VOLUME_FIELDS, limit: 100 },
    { appSecret: cred.appSecret, proxy: cred.proxy },
  ));
}

// ads from this tool that will be born active and don't exist on Meta yet (no fb_id; pending or running, from jobs the
// worker will process), per page; paused ones don't count toward the limit. Counts across all accounts because the limit is per page.
// Only the count leaves here, so admin() doesn't expose rows from other accounts
async function countQueuedAds(pageIds: string[]): Promise<Map<string, number>> {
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

// ---------- "Verificando tokens..." when leaving step 1 ----------
// only reads the database: profile marked as expired by the sync or with an already expired token, only for the chosen accounts' profiles
export async function checkTokens(accountIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireMember();
  const ids = z.array(z.uuid()).max(100).safeParse(accountIds);
  if (!ids.success) return { ok: false, error: "Contas inválidas." };
  if (!ids.data.length) return { ok: true };
  const sb = await createClient();
  const { data: accounts, error: e } = await sb.from("ad_accounts").select("connection_id").in("id", ids.data);
  if (e) return { ok: false, error: "Não foi possível verificar os tokens." };
  const conns = [...new Set((accounts ?? []).map((a) => a.connection_id as string | null).filter((c): c is string => !!c))];
  if (!conns.length) return { ok: true };
  const { data, error } = await sb.from("connections").select("name,status,token_expires_at").in("id", conns);
  if (error) return { ok: false, error: "Não foi possível verificar os tokens." };
  const now = Date.now();
  const expired = (data ?? []).filter((c) => c.status === "expired" || (!!c.token_expires_at && Date.parse(c.token_expires_at) <= now));
  if (!expired.length) return { ok: true };
  return { ok: false, error: `${expired.length === 1 ? `Perfil “${expired[0].name}” vencido` : `${expired.length} perfis vencidos`}; reconecte em Perfis Facebook.` };
}

// ---------- Meta searches (the token never leaves the server) ----------
async function tokenOf(accountId: string): Promise<{ token: string; appSecret: string | undefined; fb: string; proxy: import("@/lib/proxy/types").ProxyConfig | null } | string> {
  const me = await getWriter();
  if (!me) return NO_PERMISSION;
  if (!z.uuid().safeParse(accountId).success) return "Selecione uma conta antes de buscar.";
  const t = await accountToken(accountId, me);
  return typeof t === "string" ? t : { token: t.token, appSecret: t.appSecret, fb: t.fb, proxy: t.proxy };
}

const metaErrorMessage = (e: unknown) =>
  e instanceof MetaError ? (e.kind === "auth" ? "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook." : e.kind === "rate_limit" ? "A Meta limitou as buscas; aguarde um instante." : "A Meta recusou a busca.") : "Falha ao buscar na Meta.";

// country: only for locations (country code); title: full title of the item in the locations list (name is for the chip);
// subtype: only for audiences (LOOKALIKE = lookalike)
export type Found = { key: string; name: string; title?: string; detail?: string; country?: string; subtype?: string };
type SearchResult = { ok: true; results: Found[] } | { ok: false; error: string };

// like the reference: 30 results with neighborhoods (no chip: the type doesn't exist in Geo); city "Nome, Estado - País", state "Nome, País"
export async function searchGeo(accountId: string, q: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const query = q.trim().slice(0, 80);
  if (query.length < 2) return { ok: true, results: [] };
  try {
    const search = (types: string[]) => graph<{ data: { key: string; name: string; type: string; country_code?: string; country_name?: string; region?: string }[] }>(t.token, "search", {
      params: { type: "adgeolocation", q: query, location_types: types, limit: 30 }, appSecret: t.appSecret, proxy: t.proxy,
    });
    // the search docs don't list "neighborhood": if Meta rejects the type, the search continues without neighborhoods
    const r = await search(["country", "region", "city", "neighborhood"]).catch((e) => (e instanceof MetaError && e.kind === "invalid" ? search(["country", "region", "city"]) : Promise.reject(e)));
    return {
      ok: true, results: (r.data ?? []).map((g) => {
        const name = g.type === "city" && g.region ? `${g.name}, ${g.region}` : g.name;
        // neighborhood with the name only, like the reference
        const title = !g.country_name || g.type === "country" || g.type === "neighborhood" ? name : g.type === "region" ? `${name}, ${g.country_name}` : `${name} - ${g.country_name}`;
        const detail = g.type === "country" ? "País" : g.type === "region" ? "Região" : g.type === "city" ? "Cidade" : `📌 ${g.type}`;
        return { key: `${g.type}:${g.key}`, name, title, detail, ...(g.country_code ? { country: g.country_code } : {}) };
      }),
    };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// audience size like the reference: "1083.8M - 1274.5M pessoas", "850K - 1.0M pessoas"
const people = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}K` : String(n));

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
        return { key: i.id, name: i.name, detail: typeof lo === "number" && typeof hi === "number" && hi > 0 ? `${people(lo)} - ${people(hi)} pessoas` : i.topic };
      }),
    };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// empty = all languages in pt-BR, alphabetically (the screen asks once and filters in the browser; "q=" with a high limit is the
// documented way to list all of them); 1 letter doesn't search; 2+ letters search on Meta (only when the full list didn't come)
export async function searchLocales(accountId: string, q: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const query = q.trim().slice(0, 80);
  if (query.length === 1) return { ok: true, results: [] };
  try {
    const r = await graph<{ data: { key: number; name: string }[] }>(t.token, "search", { params: query ? { type: "adlocale", q: query, limit: 12 } : { type: "adlocale", q: "", limit: 1000, locale: "pt_BR" }, appSecret: t.appSecret, proxy: t.proxy });
    const results = (r.data ?? []).map((l) => ({ key: String(l.key), name: l.name }));
    return { ok: true, results: query ? results : results.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// Meta behaviors: the list is fixed (a few hundred), so it filters by name or description here, with 2+ letters,
// like the reference ("trav" finds "Commuters" by the description)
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
        return { key: String(b.id), name: b.name, ...(typeof lo === "number" && typeof hi === "number" && hi > 0 ? { detail: `${people(lo)} - ${people(hi)} pessoas` } : {}) };
      }),
    };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// Meta's suggestion for beneficiary/payer (DSA); read-only, so being able to view the account is enough
export async function suggestDsa(accountId: string): Promise<{ ok: true; value: string } | { ok: false; error: string }> {
  const me = await requireMember(); // outside the try: redirect() must not be swallowed
  if (!z.uuid().safeParse(accountId).success) return { ok: false, error: "Selecione uma conta antes de pedir a sugestão." };
  if (!canView(me.role, accountId, me.allowedAccountIds)) return { ok: false, error: NO_PERMISSION };
  const t = await accountToken(accountId, me, false);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data?: { recommendations?: string[] }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/dsa_recommendations`, { appSecret: t.appSecret, proxy: t.proxy });
    const value = (r.data ?? []).flatMap((d) => d.recommendations ?? []).map((s) => String(s).trim()).find(Boolean)?.slice(0, 512);
    return value ? { ok: true, value } : { ok: false, error: "A Meta não tem sugestão para esta conta; preencha à mão." };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// subtype separates the lookalikes; the size goes below the name ("~121K pessoas"), like the reference (Meta sends -1 when it doesn't know)
export async function listAudiences(accountId: string): Promise<SearchResult> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data: { id: string; name: string; subtype?: string; approximate_count_lower_bound?: number }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/customaudiences`, { params: { fields: "id,name,subtype,approximate_count_lower_bound", limit: 100 }, appSecret: t.appSecret, proxy: t.proxy });
    return { ok: true, results: (r.data ?? []).map((a) => ({ key: a.id, name: a.name, subtype: a.subtype, ...((a.approximate_count_lower_bound ?? 0) > 0 ? { detail: `~${people(a.approximate_count_lower_bound!)} pessoas` } : {}) })) };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// re-syncs only this account's pixels (owner/manager with the account granted, via accountToken)
export async function reloadPixels(accountId: string): Promise<{ ok: true; pixels: { fbPixelId: string; name: string }[] } | { ok: false; error: string }> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  const fail = async (error: string) => {
    await logActivity({ action: "conta.pixels", targetType: "ad_account", targetId: accountId, result: "erro", detail: { error } });
    return { ok: false as const, error };
  };
  let pixels: { fbPixelId: string; name: string }[];
  try {
    const r = await graph<{ data: { id: string; name?: string }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/adspixels`, { params: { fields: "id,name", limit: 100 }, appSecret: t.appSecret, proxy: t.proxy });
    pixels = (r.data ?? []).map((p) => ({ fbPixelId: p.id, name: p.name ?? p.id }));
  } catch (e) {
    return fail(metaErrorMessage(e));
  }
  try {
    await supabaseStore().savePixels(pixels.map((p) => ({ fb_account_id: t.fb, fb_pixel_id: p.fbPixelId, name: p.name })));
  } catch {
    return fail("Não foi possível salvar os pixels; tente de novo.");
  }
  await logActivity({ action: "conta.pixels", targetType: "ad_account", targetId: accountId, result: "ok", detail: { total: pixels.length } });
  return { ok: true, pixels };
}

// ---------- existing campaign / sync ----------
export type ExistingCampaign = { id: string; name: string; objective: string; status: string; budgetMode: "CBO" | "ABO"; bidStrategy?: string; lifetime: boolean };

export async function listExistingCampaigns(accountId: string): Promise<{ ok: true; campaigns: ExistingCampaign[] } | { ok: false; error: string }> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  try {
    const r = await graph<{ data: { id: string; name: string; objective: string; status: string; daily_budget?: string; lifetime_budget?: string; bid_strategy?: string }[] }>(t.token, `act_${t.fb.replace(/^act_/, "")}/campaigns`, {
      params: { fields: "id,name,objective,status,daily_budget,lifetime_budget,bid_strategy", limit: 200, effective_status: ["ACTIVE", "PAUSED"] }, appSecret: t.appSecret, proxy: t.proxy,
    });
    return { ok: true, campaigns: (r.data ?? []).map((c) => ({ id: c.id, name: c.name, objective: c.objective, status: c.status, budgetMode: Number(c.daily_budget) || Number(c.lifetime_budget) ? "CBO" : "ABO", bidStrategy: c.bid_strategy, lifetime: Number(c.lifetime_budget) > 0 })) };
  } catch (e) { return { ok: false, error: metaErrorMessage(e) }; }
}

// syncs the chosen accounts' connections (only the ones the member can operate); RLS limits reading the accounts
export async function syncAccounts(accountIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const ids = accountIds.filter((i) => z.uuid().safeParse(i).success && canAct(me.role, i, me.allowedAccountIds));
  if (!ids.length) return { ok: false, error: "Selecione contas que você pode operar para sincronizar." };
  const { data } = await (await createClient()).from("ad_accounts").select("connection_id").in("id", ids);
  // supabase-js fills missing keys of mixed-shape rows with null; hence the filter
  const conns = [...new Set((data ?? []).map((a) => a.connection_id as string | null).filter((c): c is string => !!c))];
  if (!conns.length) return { ok: false, error: "As contas escolhidas não têm perfil conectado." };
  const errors: string[] = [];
  for (const c of conns) { const e = await syncAndLog(c); if (e) errors.push(e); }
  await logActivity({ action: "conta.sincronizar_criador", targetType: "ad_account", targetId: ids.join(",").slice(0, 200), result: errors.length ? "erro" : "ok", detail: { contas: ids.length, conexoes: conns.length, erros: errors.length } });
  return errors.length ? { ok: false, error: `${errors.length} de ${conns.length} perfis falharam: ${errors[0]}` } : { ok: true };
}

// ---------- instant form (Leads) ----------
// forms of the page chosen for the account; the page must belong to the account's connection (the token is its own)
export async function listForms(accountId: string, pageId: string): Promise<{ ok: true; forms: { id: string; name: string }[] } | { ok: false; error: string }> {
  const t = await tokenOf(accountId);
  if (typeof t === "string") return { ok: false, error: t };
  if (!/^\d{1,25}$/.test(pageId)) return { ok: false, error: "Selecione a página antes." };
  const sb = await createClient();
  const { data: account } = await sb.from("ad_accounts").select("connection_id").eq("id", accountId).maybeSingle();
  const { data: pg } = account?.connection_id ? await sb.from("pages").select("id").eq("fb_page_id", pageId).eq("connection_id", account.connection_id).limit(1) : { data: null };
  if (!pg?.length) return { ok: false, error: "Esta página não é do perfil desta conta." };
  try {
    const g = ((tk, p, o = {}) => graph(tk, p, { ...o, proxy: t.proxy })) as typeof graph;
    return { ok: true, forms: (await listLeadForms(t.token, t.appSecret, pageId, g)).map((f) => ({ id: f.id, name: f.name })) };
  } catch (e) {
    return { ok: false, error: e instanceof MetaError && e.kind === "permission" ? `Sem acesso aos formulários desta página: ${e.userMessage}` : metaErrorMessage(e) };
  }
}

// ---------- catalog (Sales with catalog) ----------
// catalogs of the BMs of the account's profile (the same functions as the Catalog screen); only whoever can create in this account
async function accountAuth(accountId: string) {
  const me = await getWriter();
  if (!me) return NO_PERMISSION;
  if (!z.uuid().safeParse(accountId).success || !canAct(me.role, accountId, me.allowedAccountIds)) return "Selecione uma conta que você pode operar.";
  const { data } = await (await createClient()).from("ad_accounts").select("connection_id").eq("id", accountId).maybeSingle();
  const a = data?.connection_id ? await connectionAuth(data.connection_id) : null;
  return a ?? "A conta não tem conexão.";
}

export async function listAccountCatalogs(accountId: string): Promise<{ ok: true; catalogs: { id: string; name: string; bm: string }[]; notices: string[] } | { ok: false; error: string }> {
  const a = await accountAuth(accountId);
  if (typeof a === "string") return { ok: false, error: a };
  try {
    const notices: string[] = [];
    const bms = await listBusinesses(a);
    const lists = await Promise.all(bms.map((b) => listCatalogs(a, b).catch((e) => { notices.push(`${b.name}: ${catalogErrorMessage(e)}`); return []; })));
    return { ok: true, notices, catalogs: lists.flat().map((c) => ({ id: c.id, name: c.name, bm: c.bmName })).sort((x, y) => x.name.localeCompare(y.name)) };
  } catch (e) { return { ok: false, error: catalogErrorMessage(e) }; }
}

export async function listAccountProductSets(accountId: string, catalogId: string): Promise<{ ok: true; sets: { id: string; name: string; products: number | null }[] } | { ok: false; error: string }> {
  if (!/^\d{1,25}$/.test(catalogId)) return { ok: false, error: "Escolha o catálogo." };
  const a = await accountAuth(accountId);
  if (typeof a === "string") return { ok: false, error: a };
  try {
    return { ok: true, sets: (await listProductSets(a, catalogId)).map((s) => ({ id: s.id, name: s.name ?? s.id, products: s.product_count ?? null })) };
  } catch (e) { return { ok: false, error: catalogErrorMessage(e) }; }
}

// ---------- "Gerar com IA" ----------
// server only: the Anthropic key never reaches the browser; inputs are bounded before calling the API
export async function generateAiTexts(input: unknown): Promise<AiResult> {
  if (!(await getWriter())) return { ok: false, error: NO_PERMISSION };
  const p = aiInputSchema.safeParse(input);
  if (!p.success) return { ok: false, error: issues(p.error).join(" ") };
  return generateTexts(p.data);
}
