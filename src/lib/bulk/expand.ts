import { renderName, type NameVars } from "@/lib/naming";
import { toMinorUnits } from "@/lib/meta/money";
import { wallToIso } from "@/lib/tz";
import { planShape, targetsEU, type BulkConfig } from "./schema";

export type PlannedItem = {
  key: string;
  parentKey?: string;
  level: "campaign" | "adset" | "ad";
  adAccountId: string;
  name: string;
  creativeId?: string;
  fbId?: string; // já existe na Meta: o worker nunca cria
  payload: Record<string, unknown>;
};

export type ExpandCtx = {
  accountNames: Record<string, string>;
  accountCurrencies: Record<string, string>;
  accountTimezones: Record<string, string>;
  creativeNames: Record<string, string>;
  now: Date;
  // opcionais (variáveis de nome novas)
  accountRealNames?: Record<string, string>; // {conta}; sem isto usa accountNames
  accountNicknames?: Record<string, string>; // {apelido}; sem isto usa o nome
  accountFbIds?: Record<string, string>; // {conta_id}: últimos 6 dígitos
  jobId?: string; // {lote}: 8 primeiros caracteres; na prévia (sem job) vira "lote"
};

const OBJETIVOS = { OUTCOME_SALES: "Vendas", OUTCOME_TRAFFIC: "Tráfego", OUTCOME_AWARENESS: "Reconhecimento", OUTCOME_LEADS: "Cadastros" } as const;
const SINGLE_TZ = "America/Sao_Paulo";
const WINDOWS = [["click", "CLICK_THROUGH"], ["view", "VIEW_THROUGH"], ["engagedView", "ENGAGED_VIDEO_VIEW"]] as const;
const GOALS = { OUTCOME_SALES: "OFFSITE_CONVERSIONS", OUTCOME_LEADS: "OFFSITE_CONVERSIONS", OUTCOME_TRAFFIC: "LINK_CLICKS", OUTCOME_AWARENESS: "REACH" } as const;

export function expand(config: BulkConfig, ctx: ExpandCtx) {
  const items: PlannedItem[] = [];
  const warnings: string[] = [];
  const totals = { campaigns: 0, adsets: 0, ads: 0, budgetPerAccount: 0 };
  const status = config.activateOnPublish ? "ACTIVE" : "PAUSED";
  const { budget } = config;
  const budgetKey = budget.type === "daily" ? "daily_budget" : "lifetime_budget";
  const countries = (config.targeting.geo_locations as { countries?: string[] } | undefined)?.countries;
  const pais = countries?.[0] ?? "";
  const shape = planShape(config);
  const adsetsPerAccount = shape.reduce((s, c) => s + c.adsets.length, 0);
  const ex = config.existingCampaign;
  const countriesAll = countries?.join("+") ?? "";
  const adsPerAccount = shape.reduce((s, c) => s + c.adsets.reduce((t, a) => t + a.ads.length, 0), 0);
  const estrutura = `${shape.length}-${adsetsPerAccount}-${adsPerAccount}`;
  const lote = ctx.jobId ? ctx.jobId.slice(0, 8) : "lote";
  const seqGlobal = { campaign: 0, adset: 0, ad: 0 };
  const sch = config.schedule;
  // tz ausente: start/end já são instantes ISO; senão são hora de parede, lida no fuso da conta (ou em São Paulo)
  const when = (v: string | undefined, accId: string) => {
    if (!v || !sch?.tz) return v;
    const zone = sch.tz === "single" ? SINGLE_TZ : ctx.accountTimezones[accId] ?? SINGLE_TZ;
    try { return wallToIso(v, zone); } catch { return undefined; } // o schema já rejeita formato inválido; nunca lança aqui
  };
  const conversion = config.objective === "OUTCOME_SALES" || config.objective === "OUTCOME_LEADS";
  const value = config.objective === "OUTCOME_SALES" && config.performanceGoal === "VALUE";
  const start = sch?.start ? new Date(when(sch.start, config.accounts[0].adAccountId) ?? sch.start) : null;
  const data = start && !Number.isNaN(start.getTime()) ? start : ctx.now;
  const mode = ex ? ex.budgetMode : budget.mode; // com campanha existente quem manda é o tipo dela
  // campanha existente com CBO: o orçamento já está na Meta, nada a gastar daqui
  totals.budgetPerAccount = ex?.budgetMode === "CBO" ? 0 : budget.amount * (mode === "CBO" ? shape.length : adsetsPerAccount);
  // DSA: beneficiário e pagador só vão nos conjuntos que alcançam a UE
  const dsa = targetsEU(config.targeting) && config.dsa ? { dsa_beneficiary: config.dsa.beneficiary, dsa_payor: config.dsa.payor } : {};

  for (const acc of config.accounts) {
    const id = acc.adAccountId;
    const currency = ctx.accountCurrencies[id];
    if (!currency) throw new Error(`Moeda da conta ${id} não encontrada; sincronize as contas e tente de novo.`);
    const conta = ctx.accountRealNames?.[id] ?? ctx.accountNames[id] ?? id;
    const apelido = ctx.accountNicknames?.[id] ?? conta;
    const contaId = (ctx.accountFbIds?.[id] ?? id).replace(/\D/g, "").slice(-6);
    if (sch?.tz === "account" && (sch.start || sch.end) && !ctx.accountTimezones[id]) warnings.push(`${conta}: sem fuso cadastrado, usando ${SINGLE_TZ}.`);
    const money = (v: number) => toMinorUnits(v, currency);
    const counters = { campaign: 0, adset: 0, ad: 0 };

    // orçamento + estratégia ficam no nível do orçamento; bid_amount/roas são sempre do conjunto
    const budgetFields = () => ({ [budgetKey]: money(budget.amount), bid_strategy: config.bidStrategy });
    const adsetBid = () => ({
      ...(config.bidAmount && (config.bidStrategy === "COST_CAP" || config.bidStrategy === "LOWEST_COST_WITH_BID_CAP") ? { bid_amount: money(config.bidAmount) } : {}),
      ...(config.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && config.roasGoal ? { bid_constraints: { roas_average_floor: Math.round(config.roasGoal * 10000) } } : {}),
    });

    const push = (level: PlannedItem["level"], template: string, v: Pick<NameVars, "campanha_n" | "conjunto_n" | "anuncio_n" | "criativo">, rest: Omit<PlannedItem, "level" | "name" | "adAccountId">) => {
      counters[level]++;
      const { name, truncated } = renderName(template, {
        ...v, conta, apelido, conta_id: contaId, data, agora: ctx.now, n: counters[level], objetivo: OBJETIVOS[config.objective], pais, paises: countriesAll,
        orcamento: mode, estrutura, seq_global: ++seqGlobal[level], pixel: acc.pixelId ?? "", lote, timeZone: ctx.accountTimezones[id],
        seqStart: config.naming.seqStart, custom: config.naming.custom,
      });
      if (truncated) warnings.push(`Nome truncado em 400 bytes (${level === "ad" ? "anúncio" : level === "adset" ? "conjunto" : "campanha"} ${rest.key}, conta ${conta}).`);
      items.push({ ...rest, level, name, adAccountId: id });
      totals[level === "ad" ? "ads" : level === "adset" ? "adsets" : "campaigns"]++;
    };
    const cname = (cid?: string) => (cid ? ctx.creativeNames[cid] ?? cid : "");

    shape.forEach((camp, ci) => {
      const ckey = `${id}:c${ci + 1}`;
      const campPayload = ex
        ? { name: ex.name, objective: config.objective, existing: true } // sem status/orçamento: a campanha não é tocada
        : { name: "", objective: config.objective, status, special_ad_categories: config.specialAdCategories ?? [], ...(config.specialAdCategories?.length ? { special_ad_category_country: config.specialAdCategoryCountry } : {}), ...(mode === "CBO" ? budgetFields() : { is_adset_budget_sharing_enabled: false }) };
      push("campaign", acc.nameOverride || config.naming.campaign, { campanha_n: ci + 1, conjunto_n: 0, anuncio_n: 0, criativo: cname(camp.creative) }, {
        key: ckey,
        creativeId: camp.creative,
        ...(ex ? { fbId: ex.id } : {}),
        payload: campPayload,
      });
      if (ex) items[items.length - 1].name = ex.name; // nome real da campanha, sem template
      camp.adsets.forEach((set, si) => {
        const skey = `${ckey}:s${si + 1}`;
        const creative = set.creative ?? camp.creative;
        const event = value ? "PURCHASE" : config.conversionEvent || (config.objective === "OUTCOME_LEADS" ? "LEAD" : "PURCHASE");
        const targeting: Record<string, unknown> = stripGeoCountry(structuredClone(config.targeting));
        for (const [key, ids] of [["custom_audiences", acc.customAudienceIds], ["excluded_custom_audiences", acc.excludedAudienceIds]] as const) {
          if (ids?.length) targeting[key] = [...((targeting[key] as { id: string }[] | undefined) ?? []), ...ids.map((x) => ({ id: x }))];
        }
        push("adset", config.naming.adset, { campanha_n: ci + 1, conjunto_n: si + 1, anuncio_n: 0, criativo: cname(creative) }, {
          key: skey,
          parentKey: ckey,
          creativeId: creative,
          payload: {
            name: "", status, targeting, billing_event: "IMPRESSIONS", optimization_goal: value ? "VALUE" : GOALS[config.objective],
            ...(conversion ? { promoted_object: { pixel_id: acc.pixelId, custom_event_type: event } } : {}),
            ...(conversion && config.attribution ? { attribution_spec: WINDOWS.flatMap(([k, event_type]) => (config.attribution![k] ? [{ event_type, window_days: config.attribution![k] }] : [])) } : {}),
            ...(sch?.start ? { start_time: when(sch.start, id) } : {}),
            ...(sch?.end ? { end_time: when(sch.end, id) } : {}),
            ...(sch?.hours ? { pacing_type: ["day_parting"], adset_schedule: [{ start_minute: sch.hours.startHour * 60, end_minute: sch.hours.endHour * 60, days: sch.hours.days, timezone_type: "ADVERTISER" }] } : {}),
            ...(mode === "ABO" ? budgetFields() : {}),
            ...adsetBid(),
            ...dsa,
          },
        });
        set.ads.forEach((cid, ai) => {
          push("ad", config.naming.ad.trim() || "{criativo}", { campanha_n: ci + 1, conjunto_n: si + 1, anuncio_n: ai + 1, criativo: cname(cid) }, {
            key: `${skey}:a${ai + 1}`,
            parentKey: skey,
            creativeId: cid,
            payload: {
              name: "", status, creativeId: cid, pageId: acc.pageId, ...(acc.instagramId ? { instagramId: acc.instagramId } : {}),
              url: acc.url || config.texts.url, ...(config.urlTags ? { urlTags: config.urlTags } : {}),
              texts: { primaryTexts: config.texts.primaryTexts, headlines: config.texts.headlines, descriptions: config.texts.descriptions, cta: config.texts.cta, ...(config.texts.displayLink ? { displayLink: config.texts.displayLink } : {}) },
            },
          });
        });
      });
    });
  }
  // o nome já truncado vai no payload também
  for (const it of items) it.payload.name = it.name;
  return { items, totals, warnings };
}

// o país das regiões/cidades só serve para detectar a UE (DSA); não vai para a Meta, que não documenta esse campo na criação
function stripGeoCountry(t: Record<string, unknown>): Record<string, unknown> {
  for (const k of ["geo_locations", "excluded_geo_locations"]) {
    const g = t[k] as Record<string, unknown> | undefined;
    if (!g) continue;
    for (const list of ["regions", "cities"]) {
      const arr = g[list] as Record<string, unknown>[] | undefined;
      if (arr) g[list] = arr.map(({ country: _c, ...rest }) => { void _c; return rest; });
    }
  }
  return t;
}
