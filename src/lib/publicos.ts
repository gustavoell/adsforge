// Públicos salvos = presets 'targeting' no formato `targeting` da Meta (tests/publicos.test.ts)
import { z } from "zod";
import { buildTargeting, defaultTForm, type Geo, type TForm } from "@/lib/bulk/plan";

export const PLATFORMS = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" } as const;

export const publicoSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome do público.").max(200, "Nome longo demais."), // 200 = limite do "Salvar preset" do assistente (preset-actions.ts)
  form: z.object({
    // grupos e bairros vêm do assistente, que não limita os locais (o teto só barra abuso); country (país do local) decide o DSA
    geo: z.array(z.object({ type: z.enum(["country", "region", "city", "country_group", "neighborhood"]), key: z.string().trim().min(1).max(40), name: z.string().max(120), country: z.string().max(10).optional() })).min(1, "Escolha ao menos um local.").max(1000, "Máximo de 1000 locais."),
    ageMin: z.number().int().min(13, "Idade mínima: 13."),
    ageMax: z.number().int().max(65, "Idade máxima: 65."),
    gender: z.enum(["all", "1", "2"]),
    interests: z.array(z.object({ id: z.string().min(1), name: z.string().max(120) })).max(100),
    behaviors: z.array(z.object({ id: z.string().min(1), name: z.string().max(120) })).max(100).optional(), // do assistente: o formulário não mostra, mas não pode apagar
    advantage: z.boolean(),
    platforms: z.array(z.enum(["facebook", "instagram", "audience_network", "messenger"])),
  }).refine((f) => f.ageMax >= f.ageMin, { message: "A idade máxima não pode ser menor que a mínima.", path: ["ageMax"] }),
});

// chaves que o formulário controla; o resto do preset original (ex.: exclusões, públicos personalizados) é preservado ao editar
const GERENCIADAS = ["geo_locations", "age_min", "age_max", "genders", "flexible_spec", "targeting_automation", "publisher_platforms"];
// shortcut: flexible_spec é refeito num bloco só, com interesses e comportamentos; demografia etc. do preset original se perdem ao editar
export function mesclar(original: Record<string, unknown> | null, form: TForm): Record<string, unknown> {
  const built = buildTargeting(form);
  const plataformas = (built.publisher_platforms ?? []) as string[];
  // *_positions de plataforma que saiu (todas, em Automáticos) caem; as das que ficam guardam as posições escolhidas no assistente
  const resto = sem(original, (k) => GERENCIADAS.includes(k) || Object.keys(PLATFORMS).some((p) => k === `${p}_positions` && !plataformas.includes(p)));
  // geo_locations: mantém location_types etc.; os locais vêm só do formulário
  return { ...resto, ...built, geo_locations: { ...sem(original?.geo_locations, (k) => LOCAIS.includes(k)), ...(built.geo_locations as Json) } };
}

type Json = Record<string, unknown>;
const LOCAIS = ["countries", "regions", "cities", "neighborhoods", "country_groups"]; // os que o paraForm lê
const sem = (o: unknown, fora: (k: string) => boolean): Json => Object.fromEntries(Object.entries((o ?? {}) as Json).filter(([k]) => !fora(k)));
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const keyOf = (v: unknown) => String(typeof v === "object" && v ? (v as Json).key : v);

export function paraForm(data: Json): TForm {
  const g = (data.geo_locations ?? {}) as Json;
  const local = (type: "region" | "city" | "neighborhood") => (k: unknown): Geo => {
    const c = (k as Json)?.country;
    return { type, key: keyOf(k), name: String((k as Json)?.name ?? keyOf(k)), ...(c ? { country: String(c) } : {}) };
  };
  const geo: Geo[] = [
    ...arr(g.country_groups).map((k) => ({ type: "country_group" as const, key: String(k), name: String(k) })),
    ...arr(g.countries).map((k) => ({ type: "country" as const, key: String(k), name: String(k) })),
    ...arr(g.regions).map(local("region")),
    ...arr(g.cities).map(local("city")),
    ...arr(g.neighborhoods).map(local("neighborhood")),
  ];
  const gs = arr(data.genders);
  const genero = gs.length === 1 ? gs[0] : null; // [1,2] = todos
  const itens = (k: "interests" | "behaviors") => arr(data.flexible_spec).flatMap((s) => arr((s as Json)?.[k])).map((i) => ({ id: String((i as Json).id), name: String((i as Json).name ?? (i as Json).id) }));
  return {
    geo, ageMin: Number(data.age_min) || defaultTForm.ageMin, ageMax: Number(data.age_max) || defaultTForm.ageMax,
    gender: genero === 1 ? "1" : genero === 2 ? "2" : "all",
    interests: itens("interests"),
    behaviors: itens("behaviors"),
    advantage: Number(((data.targeting_automation ?? {}) as Json).advantage_audience) === 1,
    platforms: arr(data.publisher_platforms).map(String),
  };
}

// colunas da tabela
export function resumo(data: Json) {
  const f = paraForm(data);
  const paises = f.geo.filter((x) => x.type === "country" || x.type === "country_group").map((x) => x.name);
  const outros = f.geo.length - paises.length;
  return {
    locais: [...paises, ...(outros ? [`+${outros} região/cidade`] : [])].join(", ") || "—",
    idade: `${f.ageMin}–${f.ageMax}`,
    genero: f.gender === "1" ? "Homens" : f.gender === "2" ? "Mulheres" : "Todos",
    interesses: f.interests.length,
    advantage: f.advantage,
    posicionamentos: f.platforms.length ? f.platforms.map((p) => PLATFORMS[p as keyof typeof PLATFORMS] ?? p).join(", ") : "Automáticos",
  };
}

// resultado de searchGeo vem como "tipo:chave"
export function parseGeoKey(k: string): { type: Geo["type"]; key: string } | null {
  const [type, ...rest] = k.split(":");
  return (type === "country" || type === "region" || type === "city") && rest.length ? { type, key: rest.join(":") } : null;
}
