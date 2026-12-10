import { describe, expect, it } from "vitest";
import { buildTargeting, defaultTForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { presetSchemas } from "@/lib/presets";
import { configSummary, mergeTargeting, toForm, audienceSchema } from "@/lib/audiences";

// audience saved by "Salvar preset" in the wizard's Audience step
const fromWizard = buildTargeting({
  ...defaultTForm,
  geo: [{ type: "country_group", key: "europe", name: "Europa" }, { type: "neighborhood", key: "123", name: "Copacabana", country: "BR" }],
  interests: [{ id: "6003", name: "Moda" }], behaviors: [{ id: "7", name: "Viajantes" }],
  platforms: ["facebook", "instagram"], positions: { facebook: ["feed"], instagram: ["stream", "story"] },
});
// saveAudience path: form opened by toForm, validated by the schema (which strips what it doesn't know) and saved by mergeTargeting
const edit = (changes: object) => mergeTargeting(fromWizard, audienceSchema.parse({ name: "Global", form: { ...toForm(fromWizard), ...changes } }).form);

describe("editing a wizard audience in /publicos", () => {
  it("shows groups and neighborhoods (with the country) and reads the behaviors", () => {
    const f = toForm(fromWizard);
    expect(f.geo).toEqual([{ type: "country_group", key: "europe", name: "europe" }, { type: "neighborhood", key: "123", name: "Copacabana", country: "BR" }]);
    expect(f.behaviors).toEqual([{ id: "7", name: "Viajantes" }]);
    expect(configSummary(fromWizard)).toBe("Europa • 18+ anos"); // group by name; neighborhoods stay out of the summary, as in the reference
  });
  it("changing the age and removing Instagram keeps behaviors and locations and removes the Instagram positions", () => {
    const t = edit({ ageMin: 25, platforms: ["facebook"] });
    expect(t.flexible_spec).toEqual([{ interests: [{ id: "6003", name: "Moda" }], behaviors: [{ id: "7", name: "Viajantes" }] }]);
    expect(t.geo_locations).toEqual(fromWizard.geo_locations);
    expect(t).toMatchObject({ age_min: 25, publisher_platforms: ["facebook"], facebook_positions: ["feed"] });
    expect(t).not.toHaveProperty("instagram_positions");
    expect(targetsEU(t)).toBe(true);
  });
  it("changing the locations removes groups and neighborhoods; Automatic removes all positions", () => {
    const t = edit({ geo: [{ type: "country", key: "BR", name: "Brasil" }], platforms: [] });
    expect(t.geo_locations).toEqual({ countries: ["BR"] });
    expect(Object.keys(t).filter((k) => k.endsWith("_positions") || k === "publisher_platforms")).toEqual([]);
    expect(mergeTargeting({ work_positions: [{ id: "1" }] }, defaultTForm)).toHaveProperty("work_positions"); // only the platform positions are dropped
  });
  it("a wizard audience with 45 cities and 6 neighborhoods stays editable; the cap warns in Portuguese", () => {
    const locations = (type: "city" | "neighborhood", n: number) => Array.from({ length: n }, (_, i) => ({ type, key: `${type}${i}`, name: `${type} ${i}`, country: "BR" }));
    const large = buildTargeting({ ...defaultTForm, geo: [...locations("city", 45), ...locations("neighborhood", 6)] });
    expect(audienceSchema.safeParse({ name: "Grande", form: toForm(large) }).success).toBe(true);
    const tooMany = audienceSchema.safeParse({ name: "Demais", form: { ...defaultTForm, geo: locations("city", 1001) } });
    expect(tooMany.success ? null : tooMany.error.issues[0]?.message).toBe("Máximo de 1000 locais.");
  });
  it("name up to 200, like the wizard's server", () => {
    expect(audienceSchema.safeParse({ name: "x".repeat(200), form: defaultTForm }).success).toBe(true);
    expect(audienceSchema.safeParse({ name: "x".repeat(201), form: defaultTForm }).success).toBe(false);
  });
});

describe("text preset: URL as in the Ads step", () => {
  const txt = { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], cta: "SHOP_NOW" };
  it("www.site.com gets https://; no domain or another scheme is still rejected", () => {
    const p = presetSchemas.text.safeParse({ ...txt, url: "www.site.com" });
    expect(p.success && p.data.url).toBe("https://www.site.com");
    for (const bad of ["abc", "ftp://a.com", "http://a b"]) expect(presetSchemas.text.safeParse({ ...txt, url: bad }).success).toBe(false);
  });
});

describe("Use a saved audience / Reuse configuration in the wizard", () => {
  it("the form comes back equal to the one that produced the targeting (buildTargeting round trip)", () => {
    const form = {
      ...defaultTForm, ageMin: 25, ageMax: 55, gender: "1" as const,
      excludedGeo: [{ type: "city" as const, key: "9", name: "Recife", country: "BR" }], locales: [{ id: 24, name: "24" }],
      excludedInterests: [{ id: "5", name: "Golfe" }], devices: ["mobile" as const], os: "ios" as const, wifiOnly: true,
      platforms: ["facebook", "instagram"], positions: { facebook: ["feed"], instagram: ["stream", "story"] },
    };
    const t = buildTargeting(form);
    expect(buildTargeting(toForm(t))).toEqual(t);
    expect(toForm(t)).toMatchObject({ ageMin: 25, ageMax: 55, positions: { facebook: ["feed"], instagram: ["stream", "story"] }, geo: [{ key: "BR", name: "Brasil" }] });
  });
  it("Advantage+ with a suggested range and manual with nothing checked stay the same; automatic doesn't become manual", () => {
    for (const f of [{ ...defaultTForm, advantage: true, ageRange: [30, 50] as [number, number] }, { ...defaultTForm, positions: {} }, defaultTForm]) {
      expect(buildTargeting(toForm(buildTargeting(f)))).toEqual(buildTargeting(f));
    }
    expect(toForm(buildTargeting(defaultTForm))).not.toHaveProperty("positions");
  });
});
