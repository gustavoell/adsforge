import { describe, expect, it } from "vitest";
import { type BulkConfig } from "@/lib/bulk/schema";
import { expand } from "@/lib/bulk/expand";

const base: BulkConfig = {
  accounts: [{ adAccountId: "act_1", pageId: "p1", pixelId: "px1" }],
  objective: "OUTCOME_TRAFFIC",
  budget: { mode: "CBO", amount: 50, type: "daily" },
  bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD",
  creatives: ["a", "b", "c", "d"],
  campaignCount: 1,
  campaignsPerCreative: 1,
  adSetsPerCampaign: 1,
  adsPerCreative: 1,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } },
  naming: { campaign: "C{campanha_n}", adset: "S{conjunto_n}", ad: "{criativo} A{anuncio_n}" },
  activateOnPublish: false,
};
const ctx = {
  accountNames: { act_1: "Loja 1", act_2: "Loja 2" },
  accountCurrencies: { act_1: "BRL", act_2: "BRL" },
  accountTimezones: { act_1: "America/Sao_Paulo", act_2: "America/Sao_Paulo" },
  creativeNames: { a: "va", b: "vb", c: "vc", d: "vd" },
  now: new Date("2026-11-22T12:00:00Z"),
};
type Account = BulkConfig["accounts"][number];
const ads = (account: Partial<Account>, o: Partial<BulkConfig> = {}) =>
  expand({ ...base, ...o, accounts: [{ ...base.accounts[0], ...account }] }, ctx).items.filter((i) => i.level === "ad");
const profiles = (account: Partial<Account>, o?: Partial<BulkConfig>) => ads(account, o).map((i) => i.payload.instagramId);

describe("expand: Instagram profiles rotated per ad", () => {
  it("2 profiles and 4 ads come out A, B, A, B", () => {
    expect(profiles({ instagramIds: ["A", "B"] })).toEqual(["A", "B", "A", "B"]);
  });

  it("the rotation follows the ad index in the account, across ad sets like the page pool", () => {
    expect(profiles({ instagramIds: ["A", "B", "C"] }, { creatives: ["a", "b"], adSetsPerCampaign: 2 })).toEqual(["A", "B", "C", "A"]);
  });

  it("old config with only instagramId produces the same payload as before: the same profile on all and nothing else changes", () => {
    const legacy = ads({ instagramId: "IG1" });
    expect(legacy.map((i) => i.payload.instagramId)).toEqual(["IG1", "IG1", "IG1", "IG1"]);
    expect(legacy.every((i) => !("instagramIds" in i.payload))).toBe(true);
    const noProfile = ads({});
    const withoutInstagram = legacy.map((i) => {
      const payload = { ...i.payload };
      delete payload.instagramId;
      return { ...i, payload };
    });
    expect(withoutInstagram).toEqual(noProfile);
    expect(ads({ instagramIds: ["IG1"] })).toEqual(legacy);
  });

  it("without a profile (or with an empty list) the ad goes without instagramId and Meta uses the page Instagram", () => {
    expect(ads({}).every((i) => !("instagramId" in i.payload))).toBe(true);
    expect(ads({ instagramIds: [] }).every((i) => !("instagramId" in i.payload))).toBe(true);
  });

  it("instagramIds takes precedence over the old instagramId when both exist", () => {
    expect(profiles({ instagramId: "IG1", instagramIds: ["A", "B"] })).toEqual(["A", "B", "A", "B"]);
  });
});
