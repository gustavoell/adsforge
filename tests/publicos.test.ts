import { describe, expect, it } from "vitest";
import { defaultTForm } from "@/lib/bulk/plan";
import { configuracao, mesclar, paraForm, publicoSchema } from "@/lib/publicos";

describe("publicoSchema", () => {
  const ok = { name: "Brasil 18+", form: { ...defaultTForm } };
  it("aceita o padrão", () => expect(publicoSchema.safeParse(ok).success).toBe(true));
  it("recusa nome vazio, sem local, idade fora da faixa ou invertida", () => {
    expect(publicoSchema.safeParse({ ...ok, name: " " }).success).toBe(false);
    expect(publicoSchema.safeParse({ ...ok, form: { ...ok.form, geo: [] } }).success).toBe(false);
    expect(publicoSchema.safeParse({ ...ok, form: { ...ok.form, ageMin: 10 } }).success).toBe(false);
    expect(publicoSchema.safeParse({ ...ok, form: { ...ok.form, ageMax: 70 } }).success).toBe(false);
    expect(publicoSchema.safeParse({ ...ok, form: { ...ok.form, ageMin: 40, ageMax: 30 } }).success).toBe(false);
    expect(publicoSchema.safeParse({ ...ok, form: { ...ok.form, platforms: ["tiktok"] } }).success).toBe(false);
  });
});

describe("formato Meta", () => {
  const form = { ...defaultTForm, gender: "2" as const, interests: [{ id: "6003", name: "Moda" }], advantage: true, platforms: ["instagram"] };
  it("ida e volta preserva os campos", () => {
    const t = mesclar(null, form);
    expect(t).toMatchObject({ geo_locations: { countries: ["BR"] }, age_min: 18, age_max: 65, genders: [2], publisher_platforms: ["instagram"], targeting_automation: { advantage_audience: 1 } });
    const back = paraForm(t);
    expect(back).toMatchObject({ gender: "2", interests: [{ id: "6003", name: "Moda" }], advantage: true, platforms: ["instagram"], ageMin: 18, ageMax: 65 });
    expect(back.geo).toEqual([{ type: "country", key: "BR", name: "Brasil" }]);
  });
  it("editar preserva chaves que o formulário não controla e troca as controladas", () => {
    const t = mesclar({ excluded_geo_locations: { countries: ["US"] }, age_min: 30, genders: [1] }, defaultTForm);
    expect(t.excluded_geo_locations).toEqual({ countries: ["US"] });
    expect(t.age_min).toBe(18);
    expect(t.genders).toBeUndefined();
  });
  it("configuração para a lista, como na referência", () => {
    expect(configuracao(mesclar(null, form))).toBe("BR • 18+ anos");
    const cidades = [1, 2, 3, 4, 5].map((k) => ({ key: String(k), name: `C${k}` }));
    expect(configuracao({ geo_locations: { countries: ["BR", "PT"], country_groups: ["europe"], regions: [{ key: "9" }], cities: cidades }, age_min: 25, locales: [6, 24] }))
      .toBe("BR, PT · Europa · 9 · C1, C2, C3 +2 • 25+ anos • 2 idiomas");
    expect(configuracao({ locales: [6] })).toBe("1 idioma");
    expect(configuracao({})).toBe("Sem configurações");
  });
});

import { parseGeoKey } from "@/lib/publicos";
describe("parseGeoKey", () => {
  it("separa tipo e chave", () => {
    expect(parseGeoKey("city:2420379")).toEqual({ type: "city", key: "2420379" });
    expect(parseGeoKey("zip:1")).toBeNull();
    expect(parseGeoKey("country")).toBeNull();
  });
});

describe("correções de edição", () => {
  it("genders [1,2] vale como todos", () => {
    expect(paraForm({ genders: [1, 2] }).gender).toBe("all");
    expect(paraForm({ genders: [1] }).gender).toBe("1");
  });
  it("editar preserva location_types e excluded_geo_locations; troca tipos de local do formulário", () => {
    const orig = { geo_locations: { countries: ["US"], cities: [{ key: "1" }], location_types: ["home"] }, excluded_geo_locations: { regions: [{ key: "9" }] } };
    const t = mesclar(orig, { ...defaultTForm }) as { geo_locations: Record<string, unknown>; excluded_geo_locations: unknown };
    expect(t.geo_locations).toEqual({ countries: ["BR"], location_types: ["home"] });
    expect(t.excluded_geo_locations).toEqual(orig.excluded_geo_locations);
  });
  it("regiões e cidades guardam o nome", () => {
    const t = mesclar(null, { ...defaultTForm, geo: [{ type: "city", key: "5", name: "Recife" }] });
    expect((t.geo_locations as { cities: unknown }).cities).toEqual([{ key: "5", name: "Recife" }]);
    expect(paraForm(t).geo[0].name).toBe("Recife");
  });
});
