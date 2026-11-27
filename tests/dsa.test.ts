import { describe, expect, it } from "vitest";
import { buildTargeting, defaultTForm } from "@/lib/bulk/plan";
import { DSA_MSG, targetsEU } from "@/lib/bulk/schema";
import { stepIssue } from "@/lib/bulk/wizard";

const geo = (g: object) => ({ geo_locations: g });

describe("targetsEU", () => {
  it("países da UE e territórios associados", () => {
    expect(targetsEU(geo({ countries: ["BR", "DE"] }))).toBe(true);
    expect(targetsEU(geo({ countries: ["RE"] }))).toBe(true); // Reunião
    expect(targetsEU(geo({ countries: ["AX"] }))).toBe(true); // Åland
    expect(targetsEU(geo({ countries: ["BR", "US", "GB", "CH", "NO"] }))).toBe(false);
  });
  it("regiões e cidades pelo campo country", () => {
    expect(targetsEU(geo({ regions: [{ key: "1", name: "Baviera", country: "DE" }] }))).toBe(true);
    expect(targetsEU(geo({ cities: [{ key: "2", name: "Paris", country: "fr" }] }))).toBe(true);
    expect(targetsEU(geo({ cities: [{ key: "3", name: "Recife", country: "BR" }], regions: [{ key: "4" }] }))).toBe(false); // sem country não dá para saber
  });
  it("exclusões e segmentação vazia não contam", () => {
    expect(targetsEU({ geo_locations: { countries: ["BR"] }, excluded_geo_locations: { countries: ["FR"] } })).toBe(false);
    expect(targetsEU({})).toBe(false);
    expect(targetsEU(undefined)).toBe(false);
    expect(targetsEU({ geo_locations: null })).toBe(false);
  });
  it("cidade escolhida na busca leva o país até a segmentação", () => {
    const t = buildTargeting({ ...defaultTForm, geo: [{ type: "city", key: "2", name: "Paris", country: "FR" }] });
    expect(t.geo_locations).toEqual({ cities: [{ key: "2", name: "Paris", country: "FR" }] });
    expect(targetsEU(t)).toBe(true);
  });
});

describe("stepIssue: DSA no passo Conjuntos", () => {
  const c = { objective: "OUTCOME_TRAFFIC" as const, budget: { mode: "CBO" as const, amount: 10, type: "daily" as const }, targeting: geo({ countries: ["PT"] }) };
  it("UE sem beneficiário ou pagador trava o passo", () => {
    expect(stepIssue(2, c)).toBe(DSA_MSG);
    expect(stepIssue(2, { ...c, dsa: { beneficiary: "Loja", payor: " " } })).toBe(DSA_MSG);
    expect(stepIssue(2, { ...c, dsa: { beneficiary: "Loja", payor: "Loja" } })).toBeNull();
    expect(stepIssue(2, { ...c, targeting: geo({ countries: ["BR"] }) })).toBeNull();
  });
});
