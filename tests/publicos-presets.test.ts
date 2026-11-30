import { describe, expect, it } from "vitest";
import { buildTargeting, defaultTForm } from "@/lib/bulk/plan";
import { targetsEU } from "@/lib/bulk/schema";
import { presetSchemas } from "@/lib/presets";
import { mesclar, paraForm, publicoSchema, resumo } from "@/lib/publicos";

// público gravado pelo "Salvar preset" do passo Público do assistente
const doAssistente = buildTargeting({
  ...defaultTForm,
  geo: [{ type: "country_group", key: "europe", name: "Europa" }, { type: "neighborhood", key: "123", name: "Copacabana", country: "BR" }],
  interests: [{ id: "6003", name: "Moda" }], behaviors: [{ id: "7", name: "Viajantes" }],
  platforms: ["facebook", "instagram"], positions: { facebook: ["feed"], instagram: ["stream", "story"] },
});
// caminho do salvarPublico: formulário aberto pelo paraForm, validado pelo schema (que tira o que não conhece) e gravado pelo mesclar
const editar = (mudar: object) => mesclar(doAssistente, publicoSchema.parse({ name: "Global", form: { ...paraForm(doAssistente), ...mudar } }).form);

describe("editar em /publicos um público do assistente", () => {
  it("mostra grupos e bairros (com o país) e lê os comportamentos", () => {
    const f = paraForm(doAssistente);
    expect(f.geo).toEqual([{ type: "country_group", key: "europe", name: "europe" }, { type: "neighborhood", key: "123", name: "Copacabana", country: "BR" }]);
    expect(f.behaviors).toEqual([{ id: "7", name: "Viajantes" }]);
    expect(resumo(doAssistente).locais).toBe("europe, +1 região/cidade");
  });
  it("mudar a idade e tirar o Instagram mantém comportamentos e locais e tira as posições do Instagram", () => {
    const t = editar({ ageMin: 25, platforms: ["facebook"] });
    expect(t.flexible_spec).toEqual([{ interests: [{ id: "6003", name: "Moda" }], behaviors: [{ id: "7", name: "Viajantes" }] }]);
    expect(t.geo_locations).toEqual(doAssistente.geo_locations);
    expect(t).toMatchObject({ age_min: 25, publisher_platforms: ["facebook"], facebook_positions: ["feed"] });
    expect(t).not.toHaveProperty("instagram_positions");
    expect(targetsEU(t)).toBe(true);
  });
  it("trocar os locais tira grupos e bairros; Automáticos tira todas as posições", () => {
    const t = editar({ geo: [{ type: "country", key: "BR", name: "Brasil" }], platforms: [] });
    expect(t.geo_locations).toEqual({ countries: ["BR"] });
    expect(Object.keys(t).filter((k) => k.endsWith("_positions") || k === "publisher_platforms")).toEqual([]);
    expect(mesclar({ work_positions: [{ id: "1" }] }, defaultTForm)).toHaveProperty("work_positions"); // só as posições das plataformas caem
  });
  it("público do assistente com 45 cidades e 6 bairros continua editável; o teto avisa em português", () => {
    const local = (type: "city" | "neighborhood", n: number) => Array.from({ length: n }, (_, i) => ({ type, key: `${type}${i}`, name: `${type} ${i}`, country: "BR" }));
    const grande = buildTargeting({ ...defaultTForm, geo: [...local("city", 45), ...local("neighborhood", 6)] });
    expect(publicoSchema.safeParse({ name: "Grande", form: paraForm(grande) }).success).toBe(true);
    const demais = publicoSchema.safeParse({ name: "Demais", form: { ...defaultTForm, geo: local("city", 1001) } });
    expect(demais.success ? null : demais.error.issues[0]?.message).toBe("Máximo de 1000 locais.");
  });
  it("nome até 200, como o servidor do assistente", () => {
    expect(publicoSchema.safeParse({ name: "x".repeat(200), form: defaultTForm }).success).toBe(true);
    expect(publicoSchema.safeParse({ name: "x".repeat(201), form: defaultTForm }).success).toBe(false);
  });
});

describe("preset de texto: URL como no passo Anúncios", () => {
  const txt = { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], cta: "SHOP_NOW" };
  it("www.site.com ganha https://; sem domínio ou com outro esquema continua recusada", () => {
    const p = presetSchemas.text.safeParse({ ...txt, url: "www.site.com" });
    expect(p.success && p.data.url).toBe("https://www.site.com");
    for (const ruim of ["abc", "ftp://a.com", "http://a b"]) expect(presetSchemas.text.safeParse({ ...txt, url: ruim }).success).toBe(false);
  });
});
