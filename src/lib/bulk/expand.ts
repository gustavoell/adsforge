import { dateParts, renderName, type NameVars } from "@/lib/naming";
import { toMinorUnits } from "@/lib/meta/money";
import { filterActivePoolPages, pickPoolPage, sortPoolPages } from "@/lib/page-pools";
import { appendProtectionTag } from "@/lib/protection";
import { wallToIso } from "@/lib/tz";
import { toMetaTargeting } from "./plan";
import { CATALOG_CREATIVE, ENGAGEMENT_DESTINATION, planShape, EMPTY_PLACEMENT_MSG, targetsEU, usesSingleText, type BulkConfig } from "./schema";

export type PlannedItem = {
  key: string;
  parentKey?: string;
  level: "campaign" | "adset" | "ad";
  adAccountId: string;
  name: string;
  creativeId?: string;
  fbId?: string; // already exists at Meta: the worker never creates it
  payload: Record<string, unknown>;
};

export type ExpandPoolPage = {
  fbPageId: string;
  name: string;
  blacklisted?: boolean;
  canAdvertise?: boolean;
  connectionId?: string;
  position?: number;
  igId?: string | null;
};

export type ExpandCtx = {
  accountNames: Record<string, string>;
  accountCurrencies: Record<string, string>;
  accountTimezones: Record<string, string>;
  creativeNames: Record<string, string>;
  now: Date;
  // optional (newer name variables)
  accountRealNames?: Record<string, string>; // {conta}; without it uses accountNames
  accountNicknames?: Record<string, string>; // {apelido}; without it uses the name
  accountFbIds?: Record<string, string>; // {conta_id}: last 6 digits
  jobId?: string; // {lote}: first 8 characters; in the preview (no job) becomes "lote"
  pageNames?: Record<string, string>; // {pagina} and {{pagina}}: page name (key = Facebook page id); without it stays ""
  accountConnections?: Record<string, string | null>; // each account's connection_id (filters a pool's compatible pages)
  pagePools?: Record<string, ExpandPoolPage[]>; // pool pages (key = poolId)
  pagePoolNames?: Record<string, string>; // pool names for error messages
  blacklistedPages?: { fbPageId: string; name?: string; connectionId?: string | null }[]; // blacklisted pages for explicit refusal
};

const SINGLE_TZ = "America/Sao_Paulo";

// form values are in the member's Default Currency (config.fx.from); each account gets them converted by the rate saved on submit
export function fxRate(fx: BulkConfig["fx"], currency: string): number {
  if (!fx || fx.from === currency) return 1;
  const t = fx.rates[currency];
  if (!t) throw new Error(`Sem câmbio de ${fx.from} para ${currency}; tente enviar de novo.`);
  return t;
}
// AdsForge variables in URL parameters ({{conta_nome}}, {{sequencial:01}}…), replaced at creation; Facebook's
// ({{campaign.id}}, {{placement}}) aren't in `v` and stay intact. Values are encoded so they don't break the query string.
// {{sequencial:XX}} (the one from the list, as in the reference) starts at 1 with a width equal to the number of X
const urlVars = (tags: string, v: Record<string, string | number>) =>
  tags.replace(/\{\{(\w+)(?::(\d+|X+))?\}\}/gi, (m, k: string, spec?: string) =>
    k === "sequencial" && spec ? String((/^\d/.test(spec) ? parseInt(spec, 10) : 1) + Number(v.sequencial) - 1).padStart(spec.length, "0") : Object.hasOwn(v, k) ? encodeURIComponent(String(v[k])) : m);
const WINDOWS = [["click", "CLICK_THROUGH"], ["view", "VIEW_THROUGH"], ["engagedView", "ENGAGED_VIDEO_VIEW"]] as const;
const GOALS = { OUTCOME_SALES: "OFFSITE_CONVERSIONS", OUTCOME_LEADS: "OFFSITE_CONVERSIONS", OUTCOME_TRAFFIC: "LINK_CLICKS", OUTCOME_AWARENESS: "REACH", OUTCOME_ENGAGEMENT: "POST_ENGAGEMENT", OUTCOME_APP_PROMOTION: "APP_INSTALLS" } as const;
// link Meta requires on a lead ad with a form (Lead Ads > Create guide)
export const LEAD_LINK = "https://fb.me/";

// the ad set's goal, destination and promoted object (ODAX table from the Campaign reference; catalog: Advantage+ Catalog Ads guide)
function optimization(config: BulkConfig, acc: BulkConfig["accounts"][number]): Record<string, unknown> {
  const o = config.objective;
  if (config.catalog) return { optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { product_set_id: config.catalog.productSetId, custom_event_type: config.conversionEvent || "PURCHASE" } };
  if (o === "OUTCOME_LEADS" && config.leadForm) return { optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD", promoted_object: { page_id: acc.pageId } };
  if (o === "OUTCOME_ENGAGEMENT") { const g = config.engagementGoal ?? "POST_ENGAGEMENT"; return { optimization_goal: g, destination_type: ENGAGEMENT_DESTINATION[g] }; }
  if (o === "OUTCOME_APP_PROMOTION") return { optimization_goal: "APP_INSTALLS", promoted_object: { application_id: config.app?.applicationId, object_store_url: config.app?.storeUrl } };
  if (o !== "OUTCOME_SALES" && o !== "OUTCOME_LEADS") return { optimization_goal: GOALS[o] };
  const value = o === "OUTCOME_SALES" && config.performanceGoal === "VALUE";
  const event = value ? "PURCHASE" : config.conversionEvent || (o === "OUTCOME_LEADS" ? "LEAD" : "PURCHASE");
  return {
    optimization_goal: value ? "VALUE" : GOALS[o], promoted_object: { pixel_id: acc.pixelId, custom_event_type: event },
    ...(config.attribution ? { attribution_spec: WINDOWS.flatMap(([k, event_type]) => (config.attribution![k] ? [{ event_type, window_days: config.attribution![k] }] : [])) } : {}),
  };
}

export function expand(config: BulkConfig, ctx: ExpandCtx) {
  const items: PlannedItem[] = [];
  const warnings: string[] = [];
  const totals = { campaigns: 0, adsets: 0, ads: 0, budgetPerAccount: 0 };
  const status = config.activateOnPublish ? "ACTIVE" : "PAUSED";
  const { budget } = config;
  const budgetKey = budget.type === "daily" ? "daily_budget" : "lifetime_budget";
  const countries = (config.targeting.geo_locations as { countries?: string[] } | undefined)?.countries;
  const country = countries?.[0] ?? "";
  const shape = planShape(config);
  const adsetsPerAccount = shape.reduce((s, c) => s + c.adsets.length, 0);
  const ex = config.existingCampaign;
  const countriesAll = countries?.join("-") ?? "";
  const adsPerAccount = shape.reduce((s, c) => s + c.adsets.reduce((t, a) => t + a.ads.length, 0), 0);
  const structure = `${shape.length}-${adsetsPerAccount}-${adsPerAccount}`;
  const jobLabel = ctx.jobId ? ctx.jobId.slice(0, 8) : "lote";
  const seqGlobal = { campaign: 0, adset: 0, ad: 0 };
  const sch = config.schedule;
  const memberTz = config.fusoMembro ?? SINGLE_TZ; // time zone from the member's Settings (default São Paulo)
  // delivery hours: each grid block becomes an adset_schedule range; with no block checked it goes without day_parting (as the reference)
  const hours = sch?.hours?.blocks.length ? sch.hours : undefined;
  // missing tz: start/end are already ISO instants; otherwise they're wall time, read in the account's time zone (or São Paulo)
  const when = (v: string | undefined, accId: string) => {
    if (!v || !sch?.tz) return v;
    const zone = sch.tz === "single" ? memberTz : ctx.accountTimezones[accId] ?? memberTz;
    try { return wallToIso(v, zone); } catch { return undefined; } // the schema already rejects invalid formats; never throws here
  };
  const start = sch?.start ? new Date(when(sch.start, config.accounts[0].adAccountId) ?? sch.start) : null;
  const data = start && !Number.isNaN(start.getTime()) ? start : ctx.now;
  const mode = ex ? ex.budgetMode : budget.mode; // with an existing campaign its type rules
  // existing campaign with CBO: the budget is already at Meta, nothing to spend from here
  totals.budgetPerAccount = ex?.budgetMode === "CBO" ? 0 : budget.amount * (mode === "CBO" ? shape.length : adsetsPerAccount);
  // DSA: beneficiary and payor only go on ad sets that reach the EU
  const dsa = targetsEU(config.targeting) && config.dsa ? { dsa_beneficiary: config.dsa.beneficiary, dsa_payor: config.dsa.payor } : {};

  for (const acc of config.accounts) {
    const id = acc.adAccountId;
    const currency = ctx.accountCurrencies[id];
    if (!currency) throw new Error(`Moeda da conta ${id} não encontrada; sincronize as contas e tente de novo.`);
    const accountName = ctx.accountRealNames?.[id] ?? ctx.accountNames[id] ?? id;
    const nickname = ctx.accountNicknames?.[id] ?? accountName;
    const accountFbId = (ctx.accountFbIds?.[id] ?? id).replace(/\D/g, "").slice(-6);
    const accConnId = ctx.accountConnections?.[id];
    let poolPages: ExpandPoolPage[] = [];
    if (acc.pagePoolId) {
      const rawPool = ctx.pagePools?.[acc.pagePoolId];
      const poolLabel = ctx.pagePoolNames?.[acc.pagePoolId] ?? acc.pagePoolId;
      if (!rawPool) throw new Error(`Pool de páginas "${poolLabel}" não encontrado para a conta ${accountName}.`);
      poolPages = filterActivePoolPages(sortPoolPages(rawPool), {
        connectionId: accConnId ?? undefined,
        requireCanAdvertise: true,
      });
      if (!poolPages.length) {
        throw new Error(`Pool de páginas "${poolLabel}" não possui páginas ativas disponíveis para a conta ${accountName}.`);
      }
    } else if (acc.pageId && ctx.blacklistedPages?.length) {
      const bl = ctx.blacklistedPages.find(
        (p) => p.fbPageId === acc.pageId && (!accConnId || !p.connectionId || p.connectionId === accConnId),
      );
      if (bl) {
        throw new Error(`A página "${bl.name ?? acc.pageId}" selecionada na conta ${accountName} está na blacklist.`);
      }
    }
    const defaultPageId = acc.pageId ?? poolPages[0]?.fbPageId ?? "";
    const defaultPageName = (acc.pageId ? ctx.pageNames?.[acc.pageId] : poolPages[0]?.name) ?? "";
    const instagramIds = acc.instagramIds?.length ? acc.instagramIds : acc.instagramId ? [acc.instagramId] : [];
    let adsetPoolIdx = 0;
    let adPoolIdx = 0;
    if (sch?.tz === "account" && (sch.start || sch.end) && !ctx.accountTimezones[id]) warnings.push(`${accountName}: sem fuso cadastrado, usando ${memberTz}.`);
    const rate = fxRate(config.fx, currency);
    const money = (v: number) => toMinorUnits(v * rate, currency); // toMinorUnits rounds to the minor unit (cent)
    const counters = { campaign: 0, adset: 0, ad: 0 };
    // spend limits per ad set (CBO only): daily or lifetime according to the campaign budget
    const lifetime = ex ? !!ex.lifetime : budget.type === "lifetime";
    const spendLimits = () => ({
      ...(budget.adsetSpendMin ? { [lifetime ? "lifetime_min_spend_target" : "daily_min_spend_target"]: money(budget.adsetSpendMin) } : {}),
      ...(budget.adsetSpendMax ? { [lifetime ? "lifetime_spend_cap" : "daily_spend_cap"]: money(budget.adsetSpendMax) } : {}),
    });
    let nowParts: ReturnType<typeof dateParts> | undefined; // URL {{ano}}…{{minuto}}: creation time in the account's time zone (only with parameters)

    // budget + strategy stay at the budget level; bid_amount/roas always belong to the ad set
    const budgetFields = () => ({ [budgetKey]: money(budget.amount), bid_strategy: config.bidStrategy });
    const adsetBid = () => ({
      ...(config.bidAmount && (config.bidStrategy === "COST_CAP" || config.bidStrategy === "LOWEST_COST_WITH_BID_CAP") ? { bid_amount: money(config.bidAmount) } : {}),
      ...(config.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && config.roasGoal ? { bid_constraints: { roas_average_floor: Math.round(config.roasGoal * 10000) } } : {}),
    });

    const push = (
      level: PlannedItem["level"],
      template: string,
      v: Pick<NameVars, "campanha_n" | "conjunto_n" | "anuncio_n" | "criativo" | "criativos"> & { pagina?: string },
      rest: Omit<PlannedItem, "level" | "name" | "adAccountId">,
    ) => {
      counters[level]++;
      const { name, truncated } = renderName(template, {
        ...v, conta: accountName, apelido: nickname, conta_id: accountFbId, data, agora: ctx.now, n: counters[level], objetivo: config.objective, pais: country, paises: countriesAll,
        orcamento: mode, estrutura: structure, seq_global: ++seqGlobal[level], pixel: acc.pixelId ?? "", lote: jobLabel, pagina: v.pagina ?? defaultPageName, timeZone: config.fusoMembro ?? ctx.accountTimezones[id],
        seqStart: config.naming.seqStart, custom: config.naming.custom,
      });
      if (truncated) warnings.push(`Nome truncado em 400 bytes (${level === "ad" ? "anúncio" : level === "adset" ? "conjunto" : "campanha"} ${rest.key}, conta ${accountName}).`);
      items.push({ ...rest, level, name, adAccountId: id });
      totals[level === "ad" ? "ads" : level === "adset" ? "adsets" : "campaigns"]++;
    };
    const cname = (cid?: string) => (cid === CATALOG_CREATIVE ? config.catalog!.productSetName : cid ? ctx.creativeNames[cid] ?? cid : "");

    const single = usesSingleText(config);
    const langs = config.languages?.enabled && config.languages.translations.length > 0 ? config.languages : undefined;
    shape.forEach((camp, ci) => {
      const ckey = `${id}:c${ci + 1}`;
      const campPayload = ex
        ? { name: ex.name, objective: config.objective, existing: true } // no status/budget: the campaign isn't touched
        : { name: "", objective: config.objective, status, ...(config.catalog ? { promoted_object: { product_catalog_id: config.catalog.id } } : {}), special_ad_categories: config.specialAdCategories ?? [], ...(config.specialAdCategories?.length ? { special_ad_category_country: config.specialAdCategoryCountry } : {}), ...(mode === "CBO" ? budgetFields() : { is_adset_budget_sharing_enabled: false }) };
      push("campaign", acc.nameOverride || config.naming.campaign, { campanha_n: ci + 1, conjunto_n: 0, anuncio_n: 0, criativo: cname(camp.creative), criativos: cname(camp.creative ?? camp.adsets[0]?.ads[0]) }, {
        key: ckey,
        creativeId: camp.creative,
        ...(ex ? { fbId: ex.id } : {}),
        payload: campPayload,
      });
      if (ex) items[items.length - 1].name = ex.name; // the campaign's real name, no template
      camp.adsets.forEach((set, si) => {
        const skey = `${ckey}:s${si + 1}`;
        const currentAdsetIdx = adsetPoolIdx++;
        const creative = set.creative ?? camp.creative;
        const targeting: Record<string, unknown> = toMetaTargeting(dropLegacyMessenger(stripGeoCountry(structuredClone(config.targeting))), config);
        for (const [key, ids] of [["custom_audiences", acc.customAudienceIds], ["excluded_custom_audiences", acc.excludedAudienceIds]] as const) {
          if (ids?.length) targeting[key] = [...((targeting[key] as { id: string }[] | undefined) ?? []), ...ids.map((x) => ({ id: x }))];
        }
        // empty name = "[criativo]_CJ01, CJ02..." as the step's (?) says; an ad set with several creatives uses the 1st (like the modal preview)
        push("adset", config.naming.adset.trim() || `{criativo}_CJ${String(si + 1).padStart(2, "0")}`, { campanha_n: ci + 1, conjunto_n: si + 1, anuncio_n: 0, criativo: cname(creative ?? set.ads[0]), criativos: [...new Set(set.ads)].map((c) => `[${cname(c)}]`).join("") }, {
          key: skey,
          parentKey: ckey,
          creativeId: creative,
          payload: {
            name: "", status, targeting, billing_event: "IMPRESSIONS", ...optimization(config, acc),
            ...(sch?.start ? { start_time: when(sch.start, id) } : {}),
            ...(sch?.end ? { end_time: when(sch.end, id) } : {}),
            ...(hours ? { pacing_type: ["day_parting"], adset_schedule: hours.blocks.map((b) => ({ start_minute: b.startHour * 60, end_minute: b.endHour * 60, days: b.days, timezone_type: hours.tz })) } : {}),
            ...(mode === "ABO" ? budgetFields() : {}),
            ...(mode === "CBO" ? spendLimits() : {}),
            ...adsetBid(),
            ...dsa,
          },
        });
        const cj = String(si + 1).padStart(2, "0");
        const noUrl = (config.objective === "OUTCOME_LEADS" && !!config.leadForm) || config.objective === "OUTCOME_APP_PROMOTION";
        set.ads.forEach((cid, ai) => {
          const currentAdIdx = adPoolIdx++;
          const picked = acc.pagePoolId
            ? pickPoolPage(poolPages, {
                mode: acc.pageDistribution ?? "ad",
                adsetIndex: currentAdsetIdx,
                adIndex: currentAdIdx,
              })
            : null;
          const adPageId = picked ? picked.fbPageId : defaultPageId;
          const adPageName = picked ? picked.name : (ctx.pageNames?.[adPageId] ?? defaultPageName);
          const adInstagramId = instagramIds.length ? instagramIds[currentAdIdx % instagramIds.length] : undefined;
          let tags: string | undefined;
          if (config.urlTags) {
            const h = (nowParts ??= dateParts(ctx.now, ctx.accountTimezones[id] ?? memberTz));
            tags = urlVars(config.urlTags, {
              conta_nome: accountName, conta_apelido: nickname, conta_id: accountFbId, criativo: cname(cid), criativos: `[${cname(cid)}]`, budget: mode,
              pixel: acc.pixelId ?? "", estrutura: structure, objetivo: config.objective, pagina: adPageName, catalogo_nome: config.catalog?.name ?? "", conjunto_de_produtos: config.catalog?.productSetName ?? "",
              fila: jobLabel, index: cj, conjunto: cj, adset: cj, sequencial: ai + 1, ano: h.AAAA, mes: h.MM, dia: h.DD, hora: h.HH, minuto: h.mm,
            });
          }
          if (config.protection?.antiSpy && !noUrl) {
            tags = appendProtectionTag(tags, config.protection.tokenPrefix) || undefined;
          }
          push("ad", config.naming.ad.trim() || "{criativo}", { campanha_n: ci + 1, conjunto_n: si + 1, anuncio_n: ai + 1, criativo: cname(cid), criativos: `[${cname(cid)}]`, pagina: adPageName }, {
            key: `${skey}:a${ai + 1}`,
            parentKey: skey,
            creativeId: cid === CATALOG_CREATIVE ? undefined : cid,
            payload: {
              name: "", status, pageId: adPageId, ...(adInstagramId ? { instagramId: adInstagramId } : {}),
              // the worker builds the creative by type: catalog (template), instant form, app or a regular link with the media
              ...(config.catalog ? { catalog: { productSetId: config.catalog.productSetId } } : { creativeId: cid }),
              ...(config.objective === "OUTCOME_LEADS" && config.leadForm ? { leadFormId: acc.leadFormId } : {}),
              ...(config.objective === "OUTCOME_APP_PROMOTION" && config.app ? { app: config.app } : {}),
              url: config.objective === "OUTCOME_APP_PROMOTION" && config.app ? config.app.storeUrl : config.objective === "OUTCOME_LEADS" && config.leadForm ? LEAD_LINK : acc.url || config.texts.url,
              ...(tags ? { urlTags: tags } : {}),
              // always present (empty/false = all OPT_OUT in the worker); an old item without these keys is created as before
              creativeFeatures: config.creativeFeatures ?? {}, multiAdvertiser: !!config.multiAdvertiser,
              texts: { primaryTexts: config.texts.primaryTexts, headlines: config.texts.headlines, descriptions: config.texts.descriptions, cta: config.texts.cta, ...(config.texts.displayLink ? { displayLink: config.texts.displayLink } : {}) },
              ...(langs && !single ? { languages: langs } : {}),
            },
          });
        });
      });
    });
  }
  const t = config.texts;
  if (usesSingleText(config) && [t.primaryTexts, t.headlines, t.descriptions].some((l) => l.length > 1)) warnings.push("Variações de texto: neste tipo de anúncio só a primeira opção de cada campo é enviada.");
  if (usesSingleText(config) && config.languages?.enabled && config.languages.translations.length > 0) {
    warnings.push("Idiomas: neste tipo de anúncio apenas o idioma padrão é enviado.");
  }
  // the already-truncated name goes in the payload too
  for (const it of items) it.payload.name = it.name;
  return { items, totals, warnings };
}


// Meta removed Messenger's messenger_home and story (OCC 2025 and v26.0), but old drafts and presets still have them: they're dropped here,
// and Messenger leaves the list if left without a position; with no platform left, refuses like an empty manual placement
function dropLegacyMessenger(t: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(t.messenger_positions)) return t;
  const remaining = t.messenger_positions.filter((p) => p !== "messenger_home" && p !== "story");
  if (remaining.length) { t.messenger_positions = remaining; return t; }
  delete t.messenger_positions;
  if (Array.isArray(t.publisher_platforms)) {
    const pp = t.publisher_platforms.filter((p) => p !== "messenger");
    if (!pp.length) throw new Error(EMPTY_PLACEMENT_MSG);
    t.publisher_platforms = pp;
  }
  return t;
}

// the country of regions/cities/neighborhoods is only used to detect the EU (DSA); it isn't sent to Meta, which doesn't document that field on creation
function stripGeoCountry(t: Record<string, unknown>): Record<string, unknown> {
  for (const k of ["geo_locations", "excluded_geo_locations"]) {
    const g = t[k] as Record<string, unknown> | undefined;
    if (!g) continue;
    for (const list of ["regions", "cities", "neighborhoods"]) {
      const arr = g[list] as Record<string, unknown>[] | undefined;
      if (arr) g[list] = arr.map(({ country: _c, ...rest }) => { void _c; return rest; });
    }
  }
  return t;
}
