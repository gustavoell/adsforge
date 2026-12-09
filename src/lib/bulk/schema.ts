import { z } from "zod";
import { httpUrl, namingPresetSchema, targetingPresetSchema, textPresetSchema } from "@/lib/presets";
import { languagesConfigSchema } from "./languages";

export const MAX_ADS_PER_JOB = 5000;
export const MAX_INSTAGRAM_PER_ACCOUNT = 10;

export const SPECIAL_CATEGORIES = ["FINANCIAL_PRODUCTS_SERVICES", "EMPLOYMENT", "HOUSING", "ISSUES_ELECTIONS_POLITICS", "ONLINE_GAMBLING_AND_GAMING"] as const;

const count = z.number({ error: "Informe um número" }).int("Use um número inteiro").min(1, "Mínimo 1").max(MAX_ADS_PER_JOB, `Máximo ${MAX_ADS_PER_JOB}`);

// DSA (Digital Services Act): países da UE e territórios associados
const EU = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "AX", "GF", "GP", "MQ", "RE", "YT", "MF"]);
// grupos conferidos sem território da UE; qualquer outro conta como UE (ex.: América do Sul tem a Guiana Francesa; Caribe, Guadalupe)
const GRUPOS_FORA_DA_UE = new Set(["mercosur", "nafta", "gcc", "central_america"]);
export const DSA_MSG = "Informe beneficiário e pagador (a Meta exige para anúncios na União Europeia)";
export const POSICAO_VAZIA = "Posicionamentos inválidos: Selecione pelo menos um posicionamento válido";
const dsaText = z.string().trim().min(1, DSA_MSG).max(512, "Beneficiário e pagador: no máximo 512 caracteres");

// a segmentação alcança a UE? países em geo_locations.countries ou o `country` de regiões, cidades etc. (exclusões não contam)
export function targetsEU(targeting: unknown): boolean {
  const geo = (targeting as { geo_locations?: Record<string, unknown> } | null | undefined)?.geo_locations ?? {};
  return Object.entries(geo).some(([k, v]) => Array.isArray(v) && v.some((x) => (k === "country_groups" ? !GRUPOS_FORA_DA_UE.has(String(x)) : EU.has(String(k === "countries" ? x : x?.country).toUpperCase()))));
}

// Engajamento: meta de otimização -> destination_type (tabela ODAX da referência de Campaign na Graph API)
export const ENGAGEMENT_GOALS = ["POST_ENGAGEMENT", "THRUPLAY"] as const;
export const ENGAGEMENT_DESTINO: Record<(typeof ENGAGEMENT_GOALS)[number], string> = { POST_ENGAGEMENT: "ON_POST", THRUPLAY: "ON_VIDEO" };
// tipos de botão aceitos no anúncio de cadastro com formulário (guia Lead Ads > Create)
export const LEAD_CTAS = ["APPLY_NOW", "DOWNLOAD", "GET_QUOTE", "LEARN_MORE", "SIGN_UP", "SUBSCRIBE"] as const;
// item de anúncio do catálogo: não há mídia, o "criativo" é o próprio conjunto de produtos
export const CATALOGO = "catalogo";

// catálogo (template_data), formulário instantâneo e app: o worker monta object_story_spec com um texto só (os guias da Meta
// desses tipos não usam asset_feed_spec)
export const unicoTexto = (c: { catalog?: unknown; objective?: string; leadForm?: boolean }) =>
  !!c.catalog || (c.objective === "OUTCOME_LEADS" && !!c.leadForm) || c.objective === "OUTCOME_APP_PROMOTION";

export const bulkConfigSchema = z
  .object({
    accounts: z
      .array(
        z.object({
          adAccountId: z.string().min(1),
          pageId: z.string().optional(),
          pagePoolId: z.string().min(1).optional(),
          pageDistribution: z.enum(["ad", "adset"]).optional(),
          instagramId: z.string().optional(), // rascunhos e lotes antigos: um perfil só; instagramIds tem prioridade
          instagramIds: z.array(z.string().min(1)).max(MAX_INSTAGRAM_PER_ACCOUNT, `Máximo de ${MAX_INSTAGRAM_PER_ACCOUNT} perfis do Instagram por conta`).optional(), // rodízio por anúncio
          pixelId: z.string().optional(),
          url: z.union([z.literal(""), httpUrl]).optional(),
          nameOverride: z.string().optional(),
          customAudienceIds: z.array(z.string()).optional(),
          excludedAudienceIds: z.array(z.string()).optional(),
          leadFormId: z.string().regex(/^\d{1,25}$/, "Formulário inválido").optional(), // formulário instantâneo da página desta conta (Leads)
        }),
      )
      .min(1, "Selecione ao menos 1 conta")
      .max(100, "Máximo de 100 contas por lote"),
    objective: z.enum(["OUTCOME_SALES", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_LEADS", "OUTCOME_ENGAGEMENT", "OUTCOME_APP_PROMOTION"]),
    engagementGoal: z.enum(ENGAGEMENT_GOALS).optional(), // Engajamento; ausente = POST_ENGAGEMENT
    leadForm: z.boolean().optional(), // Leads: true = formulário instantâneo (ON_AD); ausente = conversão no site (pixel)
    app: z.object({ applicationId: z.string().trim().regex(/^\d{1,25}$/, "ID do app inválido (só números)"), storeUrl: httpUrl }).optional(), // Promoção de App
    // Vendas com catálogo: anúncios montados a partir dos produtos do conjunto (dispensa criativos)
    catalog: z.object({ id: z.string().regex(/^\d{1,25}$/, "Escolha o catálogo"), name: z.string().max(400), productSetId: z.string().regex(/^\d{1,25}$/, "Escolha o conjunto de produtos"), productSetName: z.string().max(400) }).optional(),
    conversionEvent: z.string().optional(),
    performanceGoal: z.enum(["CONVERSIONS", "VALUE"]).optional(), // ausente = CONVERSIONS; VALUE só em Vendas
    // janelas de atribuição (Vendas/Cadastros); ausente = padrão da Meta (clique 7 dias, visualização 1 dia)
    attribution: z.object({ click: z.union([z.literal(1), z.literal(7)]), view: z.union([z.literal(0), z.literal(1)]), engagedView: z.union([z.literal(0), z.literal(1)]) }).optional(),
    budget: z.object({
      mode: z.enum(["CBO", "ABO"]),
      amount: z.number().positive("O orçamento deve ser maior que zero"),
      type: z.enum(["daily", "lifetime"]),
      adsetSpendMin: z.number().positive().optional(), adsetSpendMax: z.number().positive().optional(), // limites de gasto por conjunto (só CBO)
    }),
    bidStrategy: z.enum(["LOWEST_COST_WITHOUT_CAP", "COST_CAP", "LOWEST_COST_WITH_BID_CAP", "LOWEST_COST_WITH_MIN_ROAS"]),
    bidAmount: z.number().positive().optional(),
    roasGoal: z.number().positive().optional(),
    creativeLevel: z.enum(["CAMPAIGN", "ADSET", "AD", "GROUPS"]),
    creatives: z.array(z.string()), // ao menos 1, salvo no catálogo (superRefine)
    groups: z.array(z.array(z.string()).min(1)).optional(),
    campaignCount: count,
    campaignsPerCreative: count,
    adSetsPerCampaign: count,
    adsPerCreative: count,
    texts: textPresetSchema,
    languages: languagesConfigSchema.optional(),
    urlTags: z.string().max(1000, "Máximo de 1000 caracteres").regex(/^[^\r\n]*$/, "Sem quebras de linha").optional(), // parâmetros de URL do criativo
    // proteção defensiva de página de destino (Anti-Clone / Anti-Spy): valida domínio e injeta af_p em url_tags
    protection: z
      .object({
        id: z.uuid("Perfil de proteção inválido"),
        tokenPrefix: z.string().regex(/^[a-f0-9]{8}$/, "Prefixo de proteção inválido"),
        antiClone: z.boolean(),
        antiSpy: z.boolean(),
      })
      .optional(),
    // Advantage+ Creative (partialRecord: z.record com enum exigiria todas as chaves); ausente = tudo desligado
    creativeFeatures: z.partialRecord(z.enum(["stickerCta", "textImprovements", "productTags", "imageTouchUps", "videoEffects", "dynamicDescription", "siteExtensions", "relevantComments", "enhanceCta"]), z.boolean()).optional(),
    multiAdvertiser: z.boolean().optional(), // ausente = desligado
    targeting: targetingPresetSchema,
    naming: namingPresetSchema,
    // tz ausente = start/end são instantes ISO (rascunhos antigos); "account"/"single" = hora de parede "YYYY-MM-DDTHH:mm" no fuso de cada conta / America/Sao_Paulo
    schedule: z.object({
      start: z.string().optional(), end: z.string().optional(), tz: z.enum(["account", "single"]).optional(),
      // grade 7×24 da referência em blocos (dias + faixa de horas, como o adset_schedule); tz = fuso dos horários; sem bloco = chave ligada sem horário (vai sem day_parting)
      hours: z.preprocess(
        (h) => (h && typeof h === "object" && "days" in h ? { tz: "ADVERTISER", blocks: [h] } : h), // rascunho antigo: um bloco só, no fuso da conta
        z.object({
          tz: z.enum(["USER", "ADVERTISER"]),
          blocks: z.array(z.object({ days: z.array(z.number().int().min(0).max(6)).min(1, "Escolha ao menos um dia"), startHour: z.number().int().min(0).max(23), endHour: z.number().int().min(1).max(24) })).max(168),
        }),
      ).optional(),
    }).optional(),
    activateOnPublish: z.boolean(),
    specialAdCategories: z.array(z.enum(SPECIAL_CATEGORIES)).max(6).optional(), // ausente = []
    specialAdCategoryCountry: z.array(z.string().regex(/^[A-Z]{2}$/, "País inválido")).max(250).optional(), // obrigatório com categoria especial
    // adiciona conjuntos/anúncios a uma campanha que já existe na Meta (uma conta só)
    existingCampaign: z.object({ id: z.string().regex(/^\d{5,25}$/, "Campanha existente inválida"), name: z.string().min(1).max(400), budgetMode: z.enum(["CBO", "ABO"]), bidStrategy: z.string().optional(), lifetime: z.boolean().optional() }).optional(),
    dsa: z.object({ beneficiary: dsaText, payor: dsaText }).optional(), // obrigatório se a segmentação alcança a UE
    // gravados pelo servidor no envio (nunca vêm do formulário): Moeda Padrão do membro com o câmbio do dia por moeda de conta,
    // e o Fuso Horário dele (modo "single" do agendamento e data da nomenclatura)
    fx: z.object({ from: z.enum(["BRL", "EUR", "USD"]), rates: z.record(z.string(), z.number().positive()) }).optional(),
    fusoMembro: z.string().max(64).refine((tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } }, "Fuso horário inválido").optional(),
  })
  .superRefine((c, ctx) => {
    const bad = (message: string, path: (string | number)[] = []) => ctx.addIssue({ code: "custom", message, path });
    let ok = true;
    const fail: typeof bad = (m, p) => ((ok = false), bad(m, p));

    if ((c.bidStrategy === "COST_CAP" || c.bidStrategy === "LOWEST_COST_WITH_BID_CAP") && !c.bidAmount) fail("Informe o valor do teto de lance", ["bidAmount"]);
    if (c.objective === "OUTCOME_AWARENESS" && c.bidStrategy !== "LOWEST_COST_WITHOUT_CAP") fail("Reconhecimento só aceita a estratégia \"Mais resultados\"", ["bidStrategy"]);
    if (c.objective === "OUTCOME_LEADS" && c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS") fail("Cadastros não aceita ROAS mínimo", ["bidStrategy"]);
    if (c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && !c.roasGoal) fail("Informe a meta de ROAS", ["roasGoal"]);
    if (c.budget.type === "lifetime" && !c.schedule?.end) fail("Orçamento vitalício exige data de término", ["schedule", "end"]);
    if (c.budget.adsetSpendMin && c.budget.adsetSpendMax && c.budget.adsetSpendMin >= c.budget.adsetSpendMax) fail("O mínimo precisa ser menor que o máximo.", ["budget", "adsetSpendMin"]);
    if (c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && c.performanceGoal !== "VALUE") fail("ROAS mínimo exige a meta \"Maximizar valor das conversões\"", ["performanceGoal"]);
    if (c.performanceGoal === "VALUE" && c.bidStrategy !== "LOWEST_COST_WITHOUT_CAP" && c.bidStrategy !== "LOWEST_COST_WITH_MIN_ROAS") fail("Maximizar valor só aceita \"Mais resultados\" ou ROAS mínimo", ["bidStrategy"]);
    if ((c.targeting.targeting_automation as { advantage_audience?: number } | undefined)?.advantage_audience === 1) {
      if (Number(c.targeting.age_min) > 25) fail("Com Advantage+ a idade mínima deve ser no máximo 25", ["targeting", "age_min"]);
      const r = c.targeting.age_range as number[] | undefined;
      if (r && !(r.length === 2 && r[0] <= r[1])) fail("Faixa etária sugerida inválida: o mínimo deve ser menor ou igual ao máximo", ["targeting", "age_range"]);
    }
    if (Array.isArray(c.targeting.publisher_platforms) && !c.targeting.publisher_platforms.length) fail(POSICAO_VAZIA, ["targeting", "publisher_platforms"]);
    const sch = c.schedule;
    if (sch?.tz) {
      const wall = (v: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}:00Z`));
      if (sch.start && !wall(sch.start)) fail("Data de início inválida", ["schedule", "start"]);
      if (sch.end && !wall(sch.end)) fail("Data de término inválida", ["schedule", "end"]);
      else if (sch.start && sch.end && wall(sch.start) && sch.end <= sch.start) fail("O término deve ser depois do início", ["schedule", "end"]);
    }
    if (c.performanceGoal === "VALUE" && c.objective !== "OUTCOME_SALES") fail("Maximizar valor só vale para Vendas", ["performanceGoal"]);
    if (c.schedule?.hours?.blocks.length) {
      if (c.budget.type !== "lifetime" || !c.schedule.end) fail("Horários de veiculação exigem orçamento total e data de término", ["schedule", "hours"]);
      if (c.schedule.hours.blocks.some((b) => b.endHour <= b.startHour)) fail("O fim do horário deve ser depois do início", ["schedule", "hours"]);
    }
    if (new Set(c.accounts.map((a) => a.adAccountId)).size !== c.accounts.length) fail("Há contas repetidas", ["accounts"]);
    if (c.existingCampaign && c.accounts.length !== 1) fail("Campanha existente só funciona com uma conta de anúncio", ["existingCampaign"]);
    if (c.specialAdCategories?.length && !c.specialAdCategoryCountry?.length) fail("Informe ao menos um país para a categoria especial", ["specialAdCategoryCountry"]);
    if (c.existingCampaign?.lifetime && !c.schedule?.end) fail("A campanha existente tem orçamento total: informe a data de término", ["schedule", "end"]);
    if (c.existingCampaign?.budgetMode === "CBO" && c.existingCampaign.bidStrategy && c.existingCampaign.bidStrategy !== c.bidStrategy) fail("A estratégia de lance deve ser a da campanha existente", ["bidStrategy"]);
    if (c.existingCampaign && c.creativeLevel === "CAMPAIGN") fail("Com campanha existente, o nível \"Campanha\" não é permitido", ["creativeLevel"]);
    if (targetsEU(c.targeting) && !c.dsa) fail(DSA_MSG, ["dsa"]);

    if (!c.catalog && !c.creatives.length) fail("Selecione ao menos 1 criativo", ["creatives"]);
    if (c.objective === "OUTCOME_APP_PROMOTION" && !c.app) fail("Informe o ID do app e o link da loja", ["app"]);
    if (c.catalog && c.objective !== "OUTCOME_SALES") fail("Catálogo só funciona com o objetivo Vendas", ["catalog"]);
    if (c.catalog && c.existingCampaign) fail("Catálogo não funciona com campanha existente", ["catalog"]);
    if (c.catalog && c.performanceGoal === "VALUE") fail("Catálogo usa a meta \"Maximizar conversões\"", ["performanceGoal"]);
    c.accounts.forEach((a, i) => {
      const temPagina = !!a.pageId?.trim();
      const temPool = !!a.pagePoolId?.trim();
      if (!temPagina && !temPool) fail("Selecione a página", ["accounts", i, "pageId"]);
      if (temPagina && temPool) fail("Escolha uma página única ou um pool de páginas, não ambos", ["accounts", i, "pagePoolId"]);
    });

    const form = c.objective === "OUTCOME_LEADS" && !!c.leadForm;
    if (form) {
      c.accounts.forEach((a, i) => {
        if (a.pagePoolId?.trim()) fail("Com formulário instantâneo, selecione uma página única", ["accounts", i, "pagePoolId"]);
        if (!a.leadFormId) fail(`A conta ${a.adAccountId} não tem formulário instantâneo selecionado`, ["accounts", i, "leadFormId"]);
      });
      if (!(LEAD_CTAS as readonly string[]).includes(c.texts.cta)) fail("O botão do anúncio de cadastro deve ser Candidatar-se, Baixar, Solicitar orçamento, Saiba mais, Cadastrar ou Assinar", ["texts", "cta"]);
    }
    if ((c.objective === "OUTCOME_SALES" && !c.catalog) || (c.objective === "OUTCOME_LEADS" && !form)) {
      c.accounts.forEach((a, i) => !a.pixelId && fail(`A conta ${a.adAccountId} não tem pixel selecionado`, ["accounts", i, "pixelId"]));
    }

    if (new Set(c.creatives).size !== c.creatives.length) fail("Há criativos repetidos", ["creatives"]);
    if (c.languages?.enabled && !unicoTexto(c)) {
      if (!c.texts.primaryTexts.length) fail("Idiomas: preencha o texto principal do idioma padrão.", ["texts", "primaryTexts"]);
      if (!c.texts.headlines.length) fail("Idiomas: preencha o título do idioma padrão.", ["texts", "headlines"]);
    }

    if (c.creativeLevel === "GROUPS") {
      const flat = (c.groups ?? []).flat();
      const exact = flat.length === c.creatives.length && new Set(flat).size === flat.length && c.creatives.every((x) => flat.includes(x));
      if (!exact) fail("Os grupos devem conter cada criativo exatamente uma vez", ["groups"]);
    }

    if (ok) {
      // aritmético: não aloca nada antes do limite
      const perCreative = c.existingCampaign ? 1 : c.creativeLevel === "CAMPAIGN" ? c.campaignsPerCreative : c.campaignCount;
      const ads = perCreative * (c.catalog ? 1 : c.creatives.length) * c.adSetsPerCampaign * c.adsPerCreative * c.accounts.length;
      if (ads > MAX_ADS_PER_JOB) bad(`O lote geraria ${ads} anúncios; o máximo é ${MAX_ADS_PER_JOB}`);
    }
  });

export type BulkConfig = z.infer<typeof bulkConfigSchema>;

export type PlannedCampaign = { creative?: string; adsets: { creative?: string; ads: string[] }[] };

// Estrutura de UMA conta (ids de criativo por anúncio); expand repete por conta.
export function planShape(c: BulkConfig): PlannedCampaign[] {
  const rep = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
  const campaigns = c.existingCampaign ? 1 : c.campaignCount; // campanha existente: sempre 1 por conta
  const adsOf = (ids: string[]) => ids.flatMap((id) => rep(c.adsPerCreative, () => id));
  const creatives = c.catalog ? [CATALOGO] : c.creatives; // catálogo: um "criativo" só, o conjunto de produtos
  switch (c.catalog ? "AD" : c.creativeLevel) {
    case "CAMPAIGN":
      return creatives.flatMap((id) =>
        rep(c.existingCampaign ? 1 : c.campaignsPerCreative, () => ({ creative: id, adsets: rep(c.adSetsPerCampaign, () => ({ ads: adsOf([id]) })) })),
      );
    case "ADSET":
      return rep(campaigns, () => ({ adsets: creatives.flatMap((id) => rep(c.adSetsPerCampaign, () => ({ creative: id, ads: adsOf([id]) }))) }));
    case "AD":
      return rep(campaigns, () => ({ adsets: rep(c.adSetsPerCampaign, () => ({ ads: adsOf(creatives) })) }));
    case "GROUPS": {
      const g = c.groups ?? [];
      return rep(campaigns, () => ({ adsets: rep(g.length * c.adSetsPerCampaign, (i) => ({ ads: adsOf(g[i % g.length]) })) }));
    }
  }
}
