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
const withAccount = (extra: object) => bulkConfigSchema.safeParse({ ...base, accounts: [{ ...base.accounts[0], ...extra }] });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `17841400000000${i}`);

describe("schema: Instagram profiles per account", () => {
  it("accepts up to 10 profiles and rejects the 11th with a message on the field", () => {
    expect(withAccount({ instagramIds: ids(10) }).success).toBe(true);
    const r = withAccount({ instagramIds: ids(11) });
    expect(r.success).toBe(false);
    expect(r.error?.issues).toEqual([expect.objectContaining({ path: ["accounts", 0, "instagramIds"], message: "Máximo de 10 perfis do Instagram por conta" })]);
  });

  it("still accepts the old instagramId from drafts and jobs", () => {
    const r = withAccount({ instagramId: "17841400000000" });
    expect(r.success).toBe(true);
    expect(r.data?.accounts[0].instagramId).toBe("17841400000000");
  });

  it("rejects an empty profile in the list", () => {
    expect(withAccount({ instagramIds: ["17841400000000", ""] }).success).toBe(false);
  });
});
