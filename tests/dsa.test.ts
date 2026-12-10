import { describe, expect, it } from "vitest";
import { buildTargeting, defaultTForm } from "@/lib/bulk/plan";
import { DSA_MSG, targetsEU } from "@/lib/bulk/schema";
import { stepIssue } from "@/lib/bulk/wizard";

const geo = (g: object) => ({ geo_locations: g });

describe("targetsEU", () => {
  it("EU countries and associated territories", () => {
    expect(targetsEU(geo({ countries: ["BR", "DE"] }))).toBe(true);
    expect(targetsEU(geo({ countries: ["RE"] }))).toBe(true); // Réunion
    expect(targetsEU(geo({ countries: ["AX"] }))).toBe(true); // Åland
    expect(targetsEU(geo({ countries: ["BR", "US", "GB", "CH", "NO"] }))).toBe(false);
  });
  it("regions and cities through the country field", () => {
    expect(targetsEU(geo({ regions: [{ key: "1", name: "Baviera", country: "DE" }] }))).toBe(true);
    expect(targetsEU(geo({ cities: [{ key: "2", name: "Paris", country: "fr" }] }))).toBe(true);
    expect(targetsEU(geo({ cities: [{ key: "3", name: "Recife", country: "BR" }], regions: [{ key: "4" }] }))).toBe(false); // without country there is no way to tell
  });
  it("exclusions and empty targeting do not count", () => {
    expect(targetsEU({ geo_locations: { countries: ["BR"] }, excluded_geo_locations: { countries: ["FR"] } })).toBe(false);
    expect(targetsEU({})).toBe(false);
    expect(targetsEU(undefined)).toBe(false);
    expect(targetsEU({ geo_locations: null })).toBe(false);
  });
  it("a city chosen in the search carries its country into the targeting", () => {
    const t = buildTargeting({ ...defaultTForm, geo: [{ type: "city", key: "2", name: "Paris", country: "FR" }] });
    expect(t.geo_locations).toEqual({ cities: [{ key: "2", name: "Paris", country: "FR" }] });
    expect(targetsEU(t)).toBe(true);
  });
});

describe("stepIssue: DSA on the Ad Sets step", () => {
  const c = { objective: "OUTCOME_TRAFFIC" as const, budget: { mode: "CBO" as const, amount: 10, type: "daily" as const }, targeting: geo({ countries: ["PT"] }) };
  // as in the reference, the step does not block: the card warns and the requirement stays in the publish validation (schema)
  it("EU without beneficiary or payer does not block the step", () => {
    expect(stepIssue(2, c)).toBeNull();
    expect(stepIssue(2, { ...c, dsa: { beneficiary: "Loja", payor: "Loja" } })).toBeNull();
    expect(DSA_MSG).toMatch(/beneficiário/);
  });
});
