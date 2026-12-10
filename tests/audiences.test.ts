import { describe, expect, it } from "vitest";
import { defaultTForm } from "@/lib/bulk/plan";
import { configSummary, mergeTargeting, toForm, audienceSchema } from "@/lib/audiences";

describe("audienceSchema", () => {
  const ok = { name: "Brasil 18+", form: { ...defaultTForm } };
  it("accepts the default", () => expect(audienceSchema.safeParse(ok).success).toBe(true));
  it("rejects empty name, no location, age out of range or inverted", () => {
    expect(audienceSchema.safeParse({ ...ok, name: " " }).success).toBe(false);
    expect(audienceSchema.safeParse({ ...ok, form: { ...ok.form, geo: [] } }).success).toBe(false);
    expect(audienceSchema.safeParse({ ...ok, form: { ...ok.form, ageMin: 10 } }).success).toBe(false);
    expect(audienceSchema.safeParse({ ...ok, form: { ...ok.form, ageMax: 70 } }).success).toBe(false);
    expect(audienceSchema.safeParse({ ...ok, form: { ...ok.form, ageMin: 40, ageMax: 30 } }).success).toBe(false);
    expect(audienceSchema.safeParse({ ...ok, form: { ...ok.form, platforms: ["tiktok"] } }).success).toBe(false);
  });
});

describe("Meta format", () => {
  const form = { ...defaultTForm, gender: "2" as const, interests: [{ id: "6003", name: "Moda" }], advantage: true, platforms: ["instagram"] };
  it("round trip preserves the fields", () => {
    const t = mergeTargeting(null, form);
    expect(t).toMatchObject({ geo_locations: { countries: ["BR"] }, age_min: 18, age_max: 65, genders: [2], publisher_platforms: ["instagram"], targeting_automation: { advantage_audience: 1 } });
    const back = toForm(t);
    expect(back).toMatchObject({ gender: "2", interests: [{ id: "6003", name: "Moda" }], advantage: true, platforms: ["instagram"], ageMin: 18, ageMax: 65 });
    expect(back.geo).toEqual([{ type: "country", key: "BR", name: "Brasil" }]);
  });
  it("editing preserves keys the form does not control and replaces the controlled ones", () => {
    const t = mergeTargeting({ excluded_geo_locations: { countries: ["US"] }, age_min: 30, genders: [1] }, defaultTForm);
    expect(t.excluded_geo_locations).toEqual({ countries: ["US"] });
    expect(t.age_min).toBe(18);
    expect(t.genders).toBeUndefined();
  });
  it("summary for the list, as in the reference", () => {
    expect(configSummary(mergeTargeting(null, form))).toBe("BR • 18+ anos");
    const cities = [1, 2, 3, 4, 5].map((k) => ({ key: String(k), name: `C${k}` }));
    expect(configSummary({ geo_locations: { countries: ["BR", "PT"], country_groups: ["europe"], regions: [{ key: "9" }], cities }, age_min: 25, locales: [6, 24] }))
      .toBe("BR, PT · Europa · 9 · C1, C2, C3 +2 • 25+ anos • 2 idiomas");
    expect(configSummary({ locales: [6] })).toBe("1 idioma");
    expect(configSummary({})).toBe("Sem configurações");
  });
});

import { parseGeoKey } from "@/lib/audiences";
describe("parseGeoKey", () => {
  it("splits type and key", () => {
    expect(parseGeoKey("city:2420379")).toEqual({ type: "city", key: "2420379" });
    expect(parseGeoKey("zip:1")).toBeNull();
    expect(parseGeoKey("country")).toBeNull();
  });
});

describe("editing fixes", () => {
  it("genders [1,2] counts as all", () => {
    expect(toForm({ genders: [1, 2] }).gender).toBe("all");
    expect(toForm({ genders: [1] }).gender).toBe("1");
  });
  it("editing preserves location_types and excluded_geo_locations; replaces the form's location types", () => {
    const orig = { geo_locations: { countries: ["US"], cities: [{ key: "1" }], location_types: ["home"] }, excluded_geo_locations: { regions: [{ key: "9" }] } };
    const t = mergeTargeting(orig, { ...defaultTForm }) as { geo_locations: Record<string, unknown>; excluded_geo_locations: unknown };
    expect(t.geo_locations).toEqual({ countries: ["BR"], location_types: ["home"] });
    expect(t.excluded_geo_locations).toEqual(orig.excluded_geo_locations);
  });
  it("regions and cities keep the name", () => {
    const t = mergeTargeting(null, { ...defaultTForm, geo: [{ type: "city", key: "5", name: "Recife" }] });
    expect((t.geo_locations as { cities: unknown }).cities).toEqual([{ key: "5", name: "Recife" }]);
    expect(toForm(t).geo[0].name).toBe("Recife");
  });
});
