import { describe, expect, it } from "vitest";
import { expand } from "@/lib/bulk/expand";
import type { BulkConfig } from "@/lib/bulk/schema";
import { accountBlock, buildItemRows, buildTargeting, defaultTForm, formatBudget } from "@/lib/bulk/plan";

const cfg: BulkConfig = {
  accounts: [{ adAccountId: "a1", pageId: "p1" }],
  objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: ["m1", "m2"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
  texts: { primaryTexts: ["x"], headlines: [], descriptions: [], url: "https://x.com", cta: "LEARN_MORE" },
  targeting: {}, naming: { campaign: "C{n}", adset: "S{n}", ad: "A{n}" }, activateOnPublish: false,
};
const ctx = { accountNames: { a1: "Conta" }, accountCurrencies: { a1: "BRL" }, accountTimezones: { a1: "America/Sao_Paulo" }, creativeNames: {}, now: new Date("2026-01-01T12:00:00Z") };

describe("buildItemRows", () => {
  it("maps parents by key and numbers seq in expand order", () => {
    const { items } = expand(cfg, ctx); // 1 campaign, 1 ad set, 2 ads
    let n = 0;
    const r = buildItemRows("job", items, () => `id${++n}`);
    expect(r.campaign).toHaveLength(1);
    expect(r.adset[0].parent_id).toBe(r.campaign[0].id);
    expect(r.ad.map((x) => x.parent_id)).toEqual([r.adset[0].id, r.adset[0].id]);
    expect([...r.campaign, ...r.adset, ...r.ad].map((x) => x.seq).sort()).toEqual([0, 1, 2, 3]);
    expect(r.campaign[0].parent_id).toBeNull();
  });
  it("rejects a missing parent", () => {
    expect(() => buildItemRows("j", [{ key: "k", parentKey: "z", level: "ad", adAccountId: "a", name: "n", payload: {} }])).toThrow();
  });
});

describe("accountBlock", () => {
  const ok = { connection_id: "c", status: "ativa" };
  it("allows an active, connected and permitted account", () => expect(accountBlock(ok, true)).toBeNull());
  it("an account that was not refreshed (sumiu) does not block, as in the reference", () => expect(accountBlock({ ...ok, status: "sumiu" }, true)).toBeNull());
  it("blocks without connection, with a status other than ativa and without permission", () => {
    expect(accountBlock({ ...ok, connection_id: null }, true)).toBe("Sem conexão");
    expect(accountBlock({ ...ok, status: "desativada" }, true)).toContain("desativada");
    expect(accountBlock(ok, false)).toContain("permissão");
  });
});

describe("formatBudget", () => {
  it("formats in the account currency, rounding to 2 decimals", () => {
    expect(formatBudget(10.005, "BRL").replace(/\s/g, " ")).toBe("R$ 10,01");
    expect(formatBudget(1500, "JPY")).toContain("1.500");
  });
});

describe("buildTargeting", () => {
  it("builds geo, age and interests", () => {
    const t = buildTargeting({ ...defaultTForm, gender: "2", interests: [{ id: "1", name: "Moda" }] }) as Record<string, unknown>;
    expect(t.geo_locations).toEqual({ countries: ["BR"] });
    expect(t.genders).toEqual([2]);
    expect(t.flexible_spec).toEqual([{ interests: [{ id: "1", name: "Moda" }] }]);
    expect(t.publisher_platforms).toBeUndefined();
  });
  it("manual placements send each platform's positions; empty manual sends []", () => {
    const m = buildTargeting({ ...defaultTForm, platforms: ["facebook"], positions: { facebook: ["feed"] } });
    expect(m).toMatchObject({ publisher_platforms: ["facebook"], facebook_positions: ["feed"] });
    expect(m).not.toHaveProperty("instagram_positions");
    expect(buildTargeting({ ...defaultTForm, platforms: [], positions: {} }).publisher_platforms).toEqual([]);
    expect(buildTargeting({ ...defaultTForm, platforms: ["instagram"] })).not.toHaveProperty("instagram_positions"); // old draft
  });
  it("neighborhood goes in geo_locations.neighborhoods", () => {
    const t = buildTargeting({ ...defaultTForm, geo: [{ type: "neighborhood", key: "123", name: "Copacabana", country: "BR" }] });
    expect(t.geo_locations).toEqual({ neighborhoods: [{ key: "123", name: "Copacabana", country: "BR" }] });
  });
});
