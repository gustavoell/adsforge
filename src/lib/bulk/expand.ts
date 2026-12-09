import { dateParts, renderName, type NameVars } from "@/lib/naming";
import { toMinorUnits } from "@/lib/meta/money";
import { filterActivePoolPages, pickPoolPage, sortPoolPages } from "@/lib/paginas-pools";
import { appendProtectionTag } from "@/lib/protecao";
import { wallToIso } from "@/lib/tz";
import { targetingParaMeta } from "./plan";
import { CATALOGO, ENGAGEMENT_DESTINO, planShape, POSICAO_VAZIA, targetsEU, unicoTexto, type BulkConfig } from "./schema";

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
  // opcionais (variáveis de nome novas)
  accountRealNames?: Record<string, string>; // {conta}; sem isto usa accountNames
  accountNicknames?: Record<string, string>; // {apelido}; sem isto usa o nome
  accountFbIds?: Record<string, string>; // {conta_id}: últimos 6 dígitos
  jobId?: string; // {lote}: 8 primeiros caracteres; na prévia (sem job) vira "lote"
  pageNames?: Record<string, string>; // {pagina} e {{pagina}}: nome da página (chave = id da página no Facebook); sem isto fica ""
  accountConnections?: Record<string, string | null>; // connection_id de cada conta (filtra páginas compatíveis de um pool)
  pagePools?: Record<string, ExpandPoolPage[]>; // páginas do pool (chave = poolId)
  pagePoolNames?: Record<string, string>; // nomes dos pools para mensagens de erro
  blacklistedPages?: { fbPageId: string; name?: string; connectionId?: string | null }[]; // páginas em blacklist para recusa explícita
};

const SINGLE_TZ = "America/Sao_Paulo";

// valores do formulário estão na Moeda Padrão do membro (config.fx.from); cada conta recebe convertido pelo câmbio gravado no envio
export function taxaFx(fx: BulkConfig["fx"], currency: string): number {
  if (!fx || fx.from === currency) return 1;
  const t = fx.rates[currency];
  if (!t) throw new Error(`Sem câmbio de ${fx.from} para ${currency}; tente enviar de novo.`);
  return t;
}
// variáveis do AdsForge nos parâmetros de URL ({{conta_nome}}, {{sequencial:01}}…), trocadas na criação; as do Facebook
// ({{campaign.id}}, {{placement}}) não estão em `v` e seguem intactas. Valores vão codificados para não quebrar a query string.
// {{sequencial:XX}} (o da lista, como na referência) começa em 1 com a largura igual ao número de X
const urlVars = (tags: string, v: Record<string, string | number>) =>
  tags.replace(/\{\{(\w+)(?::(\d+|X+))?\}\}/gi, (m, k: string, ini?: string) =>
    k === "sequencial" && ini ? String((/^\d/.test(ini) ? parseInt(ini, 10) : 1) + Number(v.sequencial) - 1).padStart(ini.length, "0") : Object.hasOwn(v, k) ? encodeURIComponent(String(v[k])) : m);
const WINDOWS = [["click", "CLICK_THROUGH"], ["view", "VIEW_THROUGH"], ["engagedView", "ENGAGED_VIDEO_VIEW"]] as const;
const GOALS = { OUTCOME_SALES: "OFFSITE_CONVERSIONS", OUTCOME_LEADS: "OFFSITE_CONVERSIONS", OUTCOME_TRAFFIC: "LINK_CLICKS", OUTCOME_AWARENESS: "REACH", OUTCOME_ENGAGEMENT: "POST_ENGAGEMENT", OUTCOME_APP_PROMOTION: "APP_INSTALLS" } as const;
// link que a Meta exige no anúncio de cadastro com formulário (guia Lead Ads > Create)
export const LEAD_LINK = "https://fb.me/";

// meta, destino e objeto promovido do conjunto (tabela ODAX da referência de Campaign; catálogo: guia Advantage+ Catalog Ads)
function otimizacao(config: BulkConfig, acc: BulkConfig["accounts"][number]): Record<string, unknown> {
  const o = config.objective;
  if (config.catalog) return { optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { product_set_id: config.catalog.productSetId, custom_event_type: config.conversionEvent || "PURCHASE" } };
  if (o === "OUTCOME_LEADS" && config.leadForm) return { optimization_goal: "LEAD_GENERATION", destination_type: "ON_AD", promoted_object: { page_id: acc.pageId } };
  if (o === "OUTCOME_ENGAGEMENT") { const g = config.engagementGoal ?? "POST_ENGAGEMENT"; return { optimization_goal: g, destination_type: ENGAGEMENT_DESTINO[g] }; }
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
  const pais = countries?.[0] ?? "";
  const shape = planShape(config);
  const adsetsPerAccount = shape.reduce((s, c) => s + c.adsets.length, 0);
  const ex = config.existingCampaign;
  const countriesAll = countries?.join("-") ?? "";
  const adsPerAccount = shape.reduce((s, c) => s + c.adsets.reduce((t, a) => t + a.ads.length, 0), 0);
  const estrutura = `${shape.length}-${adsetsPerAccount}-${adsPerAccount}`;
  const lote = ctx.jobId ? ctx.jobId.slice(0, 8) : "lote";
  const seqGlobal = { campaign: 0, adset: 0, ad: 0 };
  const sch = config.schedule;
  const tzMembro = config.fusoMembro ?? SINGLE_TZ; // fuso das Configurações do membro (padrão São Paulo)
  // horários de veiculação: cada bloco da grade vira uma faixa do adset_schedule; sem bloco marcado vai sem day_parting (como a referência)
  const horas = sch?.hours?.blocks.length ? sch.hours : undefined;
  // tz ausente: start/end já são instantes ISO; senão são hora de parede, lida no fuso da conta (ou em São Paulo)
  const when = (v: string | undefined, accId: string) => {
    if (!v || !sch?.tz) return v;
    const zone = sch.tz === "single" ? tzMembro : ctx.accountTimezones[accId] ?? tzMembro;
    try { return wallToIso(v, zone); } catch { return undefined; } // o schema já rejeita formato inválido; nunca lança aqui
  };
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
    const accConnId = ctx.accountConnections?.[id];
    let poolPages: ExpandPoolPage[] = [];
    if (acc.pagePoolId) {
      const rawPool = ctx.pagePools?.[acc.pagePoolId];
      const poolLabel = ctx.pagePoolNames?.[acc.pagePoolId] ?? acc.pagePoolId;
      if (!rawPool) throw new Error(`Pool de páginas "${poolLabel}" não encontrado para a conta ${conta}.`);
      poolPages = filterActivePoolPages(sortPoolPages(rawPool), {
        connectionId: accConnId ?? undefined,
        requireCanAdvertise: true,
      });
      if (!poolPages.length) {
        throw new Error(`Pool de páginas "${poolLabel}" não possui páginas ativas disponíveis para a conta ${conta}.`);
      }
    } else if (acc.pageId && ctx.blacklistedPages?.length) {
      const bl = ctx.blacklistedPages.find(
        (p) => p.fbPageId === acc.pageId && (!accConnId || !p.connectionId || p.connectionId === accConnId),
      );
      if (bl) {
        throw new Error(`A página "${bl.name ?? acc.pageId}" selecionada na conta ${conta} está na blacklist.`);
      }
    }
    const defaultPageId = acc.pageId ?? poolPages[0]?.fbPageId ?? "";
    const defaultPageName = (acc.pageId ? ctx.pageNames?.[acc.pageId] : poolPages[0]?.name) ?? "";
    const instagramIds = acc.instagramIds?.length ? acc.instagramIds : acc.instagramId ? [acc.instagramId] : [];
    let adsetPoolIdx = 0;
    let adPoolIdx = 0;
    if (sch?.tz === "account" && (sch.start || sch.end) && !ctx.accountTimezones[id]) warnings.push(`${conta}: sem fuso cadastrado, usando ${tzMembro}.`);
    const taxa = taxaFx(config.fx, currency);
    const money = (v: number) => toMinorUnits(v * taxa, currency); // toMinorUnits arredonda à unidade menor (centavo)
    const counters = { campaign: 0, adset: 0, ad: 0 };
    // limites de gasto por conjunto (só CBO): diário ou total conforme o orçamento da campanha
    const vit = ex ? !!ex.lifetime : budget.type === "lifetime";
    const limites = () => ({
      ...(budget.adsetSpendMin ? { [vit ? "lifetime_min_spend_target" : "daily_min_spend_target"]: money(budget.adsetSpendMin) } : {}),
      ...(budget.adsetSpendMax ? { [vit ? "lifetime_spend_cap" : "daily_spend_cap"]: money(budget.adsetSpendMax) } : {}),
    });
    let agora: ReturnType<typeof dateParts> | undefined; // {{ano}}…{{minuto}} da URL: hora da criação no fuso da conta (só com parâmetros)

    // orçamento + estratégia ficam no nível do orçamento; bid_amount/roas são sempre do conjunto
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
        ...v, conta, apelido, conta_id: contaId, data, agora: ctx.now, n: counters[level], objetivo: config.objective, pais, paises: countriesAll,
        orcamento: mode, estrutura, seq_global: ++seqGlobal[level], pixel: acc.pixelId ?? "", lote, pagina: v.pagina ?? defaultPageName, timeZone: config.fusoMembro ?? ctx.accountTimezones[id],
        seqStart: config.naming.seqStart, custom: config.naming.custom,
      });
      if (truncated) warnings.push(`Nome truncado em 400 bytes (${level === "ad" ? "anúncio" : level === "adset" ? "conjunto" : "campanha"} ${rest.key}, conta ${conta}).`);
      items.push({ ...rest, level, name, adAccountId: id });
      totals[level === "ad" ? "ads" : level === "adset" ? "adsets" : "campaigns"]++;
    };
    const cname = (cid?: string) => (cid === CATALOGO ? config.catalog!.productSetName : cid ? ctx.creativeNames[cid] ?? cid : "");

    const single = unicoTexto(config);
    const langs = config.languages?.enabled && config.languages.translations.length > 0 ? config.languages : undefined;
    shape.forEach((camp, ci) => {
      const ckey = `${id}:c${ci + 1}`;
      const campPayload = ex
        ? { name: ex.name, objective: config.objective, existing: true } // sem status/orçamento: a campanha não é tocada
        : { name: "", objective: config.objective, status, ...(config.catalog ? { promoted_object: { product_catalog_id: config.catalog.id } } : {}), special_ad_categories: config.specialAdCategories ?? [], ...(config.specialAdCategories?.length ? { special_ad_category_country: config.specialAdCategoryCountry } : {}), ...(mode === "CBO" ? budgetFields() : { is_adset_budget_sharing_enabled: false }) };
      push("campaign", acc.nameOverride || config.naming.campaign, { campanha_n: ci + 1, conjunto_n: 0, anuncio_n: 0, criativo: cname(camp.creative), criativos: cname(camp.creative ?? camp.adsets[0]?.ads[0]) }, {
        key: ckey,
        creativeId: camp.creative,
        ...(ex ? { fbId: ex.id } : {}),
        payload: campPayload,
      });
      if (ex) items[items.length - 1].name = ex.name; // nome real da campanha, sem template
      camp.adsets.forEach((set, si) => {
        const skey = `${ckey}:s${si + 1}`;
        const currentAdsetIdx = adsetPoolIdx++;
        const creative = set.creative ?? camp.creative;
        const targeting: Record<string, unknown> = targetingParaMeta(semMessengerVelho(stripGeoCountry(structuredClone(config.targeting))), config);
        for (const [key, ids] of [["custom_audiences", acc.customAudienceIds], ["excluded_custom_audiences", acc.excludedAudienceIds]] as const) {
          if (ids?.length) targeting[key] = [...((targeting[key] as { id: string }[] | undefined) ?? []), ...ids.map((x) => ({ id: x }))];
        }
        // nome vazio = "[criativo]_CJ01, CJ02..." como diz o (?) do passo; conjunto com vários criativos usa o 1º (como a prévia do modal)
        push("adset", config.naming.adset.trim() || `{criativo}_CJ${String(si + 1).padStart(2, "0")}`, { campanha_n: ci + 1, conjunto_n: si + 1, anuncio_n: 0, criativo: cname(creative ?? set.ads[0]), criativos: [...new Set(set.ads)].map((c) => `[${cname(c)}]`).join("") }, {
          key: skey,
          parentKey: ckey,
          creativeId: creative,
          payload: {
            name: "", status, targeting, billing_event: "IMPRESSIONS", ...otimizacao(config, acc),
            ...(sch?.start ? { start_time: when(sch.start, id) } : {}),
            ...(sch?.end ? { end_time: when(sch.end, id) } : {}),
            ...(horas ? { pacing_type: ["day_parting"], adset_schedule: horas.blocks.map((b) => ({ start_minute: b.startHour * 60, end_minute: b.endHour * 60, days: b.days, timezone_type: horas.tz })) } : {}),
            ...(mode === "ABO" ? budgetFields() : {}),
            ...(mode === "CBO" ? limites() : {}),
            ...adsetBid(),
            ...dsa,
          },
        });
        const cj = String(si + 1).padStart(2, "0");
        const semUrl = (config.objective === "OUTCOME_LEADS" && !!config.leadForm) || config.objective === "OUTCOME_APP_PROMOTION";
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
            const h = (agora ??= dateParts(ctx.now, ctx.accountTimezones[id] ?? tzMembro));
            tags = urlVars(config.urlTags, {
              conta_nome: conta, conta_apelido: apelido, conta_id: contaId, criativo: cname(cid), criativos: `[${cname(cid)}]`, budget: mode,
              pixel: acc.pixelId ?? "", estrutura, objetivo: config.objective, pagina: adPageName, catalogo_nome: config.catalog?.name ?? "", conjunto_de_produtos: config.catalog?.productSetName ?? "",
              fila: lote, index: cj, conjunto: cj, adset: cj, sequencial: ai + 1, ano: h.AAAA, mes: h.MM, dia: h.DD, hora: h.HH, minuto: h.mm,
            });
          }
          if (config.protection?.antiSpy && !semUrl) {
            tags = appendProtectionTag(tags, config.protection.tokenPrefix) || undefined;
          }
          push("ad", config.naming.ad.trim() || "{criativo}", { campanha_n: ci + 1, conjunto_n: si + 1, anuncio_n: ai + 1, criativo: cname(cid), criativos: `[${cname(cid)}]`, pagina: adPageName }, {
            key: `${skey}:a${ai + 1}`,
            parentKey: skey,
            creativeId: cid === CATALOGO ? undefined : cid,
            payload: {
              name: "", status, pageId: adPageId, ...(adInstagramId ? { instagramId: adInstagramId } : {}),
              // o worker monta o criativo pelo tipo: catálogo (template), formulário instantâneo, app ou link comum com a mídia
              ...(config.catalog ? { catalog: { productSetId: config.catalog.productSetId } } : { creativeId: cid }),
              ...(config.objective === "OUTCOME_LEADS" && config.leadForm ? { leadFormId: acc.leadFormId } : {}),
              ...(config.objective === "OUTCOME_APP_PROMOTION" && config.app ? { app: config.app } : {}),
              url: config.objective === "OUTCOME_APP_PROMOTION" && config.app ? config.app.storeUrl : config.objective === "OUTCOME_LEADS" && config.leadForm ? LEAD_LINK : acc.url || config.texts.url,
              ...(tags ? { urlTags: tags } : {}),
              // sempre presentes (vazio/false = tudo OPT_OUT no worker); item antigo sem estas chaves é criado como antes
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
  if (unicoTexto(config) && [t.primaryTexts, t.headlines, t.descriptions].some((l) => l.length > 1)) warnings.push("Variações de texto: neste tipo de anúncio só a primeira opção de cada campo é enviada.");
  if (unicoTexto(config) && config.languages?.enabled && config.languages.translations.length > 0) {
    warnings.push("Idiomas: neste tipo de anúncio apenas o idioma padrão é enviado.");
  }
  // o nome já truncado vai no payload também
  for (const it of items) it.payload.name = it.name;
  return { items, totals, warnings };
}

export { unicoTexto };

// a Meta tirou messenger_home e story do Messenger (OCC 2025 e v26.0), mas rascunhos e presets antigos ainda os têm: saem daqui,
// e o Messenger sai da lista se ficar sem posição; sem nenhuma plataforma sobrando, recusa como o posicionamento manual vazio
function semMessengerVelho(t: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(t.messenger_positions)) return t;
  const resto = t.messenger_positions.filter((p) => p !== "messenger_home" && p !== "story");
  if (resto.length) { t.messenger_positions = resto; return t; }
  delete t.messenger_positions;
  if (Array.isArray(t.publisher_platforms)) {
    const pp = t.publisher_platforms.filter((p) => p !== "messenger");
    if (!pp.length) throw new Error(POSICAO_VAZIA);
    t.publisher_platforms = pp;
  }
  return t;
}

// o país das regiões/cidades/bairros só serve para detectar a UE (DSA); não vai para a Meta, que não documenta esse campo na criação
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
