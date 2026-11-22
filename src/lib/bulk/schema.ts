import { z } from "zod";
import { namingPresetSchema, targetingPresetSchema, textPresetSchema } from "@/lib/presets";

export const MAX_ADS_PER_JOB = 5000;

const count = z.number({ error: "Informe um número" }).int("Use um número inteiro").min(1, "Mínimo 1").max(MAX_ADS_PER_JOB, `Máximo ${MAX_ADS_PER_JOB}`);
const httpUrl = z.string().regex(/^https?:\/\/\S+$/, "Informe uma URL começando com http:// ou https://");

export const bulkConfigSchema = z
  .object({
    accounts: z
      .array(
        z.object({
          adAccountId: z.string().min(1),
          pageId: z.string().min(1, "Selecione a página"),
          instagramId: z.string().optional(),
          pixelId: z.string().optional(),
          url: z.union([z.literal(""), httpUrl]).optional(),
          nameOverride: z.string().optional(),
          customAudienceIds: z.array(z.string()).optional(),
        }),
      )
      .min(1, "Selecione ao menos 1 conta")
      .max(100, "Máximo de 100 contas por lote"),
    objective: z.enum(["OUTCOME_SALES", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_LEADS"]),
    conversionEvent: z.string().optional(),
    budget: z.object({
      mode: z.enum(["CBO", "ABO"]),
      amount: z.number().positive("O orçamento deve ser maior que zero"),
      type: z.enum(["daily", "lifetime"]),
    }),
    bidStrategy: z.enum(["LOWEST_COST_WITHOUT_CAP", "COST_CAP", "LOWEST_COST_WITH_BID_CAP", "LOWEST_COST_WITH_MIN_ROAS"]),
    bidAmount: z.number().positive().optional(),
    roasGoal: z.number().positive().optional(),
    creativeLevel: z.enum(["CAMPAIGN", "ADSET", "AD", "GROUPS"]),
    creatives: z.array(z.string()).min(1, "Selecione ao menos 1 criativo"),
    groups: z.array(z.array(z.string()).min(1)).optional(),
    campaignCount: count,
    campaignsPerCreative: count,
    adSetsPerCampaign: count,
    adsPerCreative: count,
    texts: textPresetSchema.extend({ url: httpUrl }),
    targeting: targetingPresetSchema,
    naming: namingPresetSchema,
    schedule: z.object({ start: z.string().optional(), end: z.string().optional() }).optional(),
    activateOnPublish: z.boolean(),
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
    if (new Set(c.accounts.map((a) => a.adAccountId)).size !== c.accounts.length) fail("Há contas repetidas", ["accounts"]);

    if (c.objective === "OUTCOME_SALES" || c.objective === "OUTCOME_LEADS") {
      c.accounts.forEach((a, i) => !a.pixelId && fail(`A conta ${a.adAccountId} não tem pixel selecionado`, ["accounts", i, "pixelId"]));
    }

    if (new Set(c.creatives).size !== c.creatives.length) fail("Há criativos repetidos", ["creatives"]);

    if (c.creativeLevel === "GROUPS") {
      const flat = (c.groups ?? []).flat();
      const exact = flat.length === c.creatives.length && new Set(flat).size === flat.length && c.creatives.every((x) => flat.includes(x));
      if (!exact) fail("Os grupos devem conter cada criativo exatamente uma vez", ["groups"]);
    }

    if (ok) {
      // aritmético: não aloca nada antes do limite
      const perCreative = c.creativeLevel === "CAMPAIGN" ? c.campaignsPerCreative : c.campaignCount;
      const ads = perCreative * c.creatives.length * c.adSetsPerCampaign * c.adsPerCreative * c.accounts.length;
      if (ads > MAX_ADS_PER_JOB) bad(`O lote geraria ${ads} anúncios; o máximo é ${MAX_ADS_PER_JOB}`);
    }
  });

export type BulkConfig = z.infer<typeof bulkConfigSchema>;

export type PlannedCampaign = { creative?: string; adsets: { creative?: string; ads: string[] }[] };

// Estrutura de UMA conta (ids de criativo por anúncio); expand repete por conta.
export function planShape(c: BulkConfig): PlannedCampaign[] {
  const rep = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
  const adsOf = (ids: string[]) => ids.flatMap((id) => rep(c.adsPerCreative, () => id));
  switch (c.creativeLevel) {
    case "CAMPAIGN":
      return c.creatives.flatMap((id) =>
        rep(c.campaignsPerCreative, () => ({ creative: id, adsets: rep(c.adSetsPerCampaign, () => ({ ads: adsOf([id]) })) })),
      );
    case "ADSET":
      return rep(c.campaignCount, () => ({ adsets: c.creatives.flatMap((id) => rep(c.adSetsPerCampaign, () => ({ creative: id, ads: adsOf([id]) }))) }));
    case "AD":
      return rep(c.campaignCount, () => ({ adsets: rep(c.adSetsPerCampaign, () => ({ ads: adsOf(c.creatives) })) }));
    case "GROUPS": {
      const g = c.groups ?? [];
      return rep(c.campaignCount, () => ({ adsets: rep(g.length * c.adSetsPerCampaign, (i) => ({ ads: adsOf(g[i % g.length]) })) }));
    }
  }
}
