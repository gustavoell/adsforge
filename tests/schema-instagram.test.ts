import { describe, expect, it } from "vitest";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";

const base: BulkConfig = {
  accounts: [{ adAccountId: "act_1", pageId: "p1", pixelId: "px1" }],
  objective: "OUTCOME_TRAFFIC",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  creatives: ["a"],
  campaignCount: 1,
  campaignsPerCreative: 1,
  adSetsPerCampaign: 1,
  adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "C", adset: "S", ad: "A" },
  activateOnPublish: false,
};
const comConta = (extra: object) => bulkConfigSchema.safeParse({ ...base, accounts: [{ ...base.accounts[0], ...extra }] });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `17841400000000${i}`);

describe("schema: perfis do Instagram por conta", () => {
  it("aceita até 10 perfis e recusa o 11º com mensagem no campo", () => {
    expect(comConta({ instagramIds: ids(10) }).success).toBe(true);
    const r = comConta({ instagramIds: ids(11) });
    expect(r.success).toBe(false);
    expect(r.error?.issues).toEqual([expect.objectContaining({ path: ["accounts", 0, "instagramIds"], message: "Máximo de 10 perfis do Instagram por conta" })]);
  });

  it("continua aceitando o instagramId antigo de rascunhos e lotes", () => {
    const r = comConta({ instagramId: "17841400000000" });
    expect(r.success).toBe(true);
    expect(r.data?.accounts[0].instagramId).toBe("17841400000000");
  });

  it("recusa perfil vazio na lista", () => {
    expect(comConta({ instagramIds: ["17841400000000", ""] }).success).toBe(false);
  });
});
