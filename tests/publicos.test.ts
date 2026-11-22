import { describe, expect, it } from "vitest";
import { defaultTForm } from "@/lib/bulk/plan";
import { mesclar, paraForm, publicoSchema, resumo } from "@/lib/publicos";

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
    expect(back.geo).toEqual([{ type: "country", key: "BR", name: "BR" }]);
  });
  it("editar preserva chaves que o formulário não controla e troca as controladas", () => {
    const t = mesclar({ excluded_geo_locations: { countries: ["US"] }, age_min: 30, genders: [1] }, defaultTForm);
    expect(t.excluded_geo_locations).toEqual({ countries: ["US"] });
    expect(t.age_min).toBe(18);
    expect(t.genders).toBeUndefined();
  });
  it("resumo para a tabela", () => {
    expect(resumo(mesclar(null, form))).toMatchObject({ locais: "BR", idade: "18–65", genero: "Mulheres", interesses: 1, advantage: true, posicionamentos: "Instagram" });
    expect(resumo({})).toMatchObject({ locais: "—", genero: "Todos", posicionamentos: "Automáticos" });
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
