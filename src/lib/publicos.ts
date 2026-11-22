// Públicos salvos = presets 'targeting' no formato `targeting` da Meta (tests/publicos.test.ts)
import { z } from "zod";
import { buildTargeting, defaultTForm, type Geo, type TForm } from "@/lib/bulk/plan";

export const PLATFORMS = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" } as const;

export const publicoSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome do público.").max(80, "Nome longo demais."),
  form: z.object({
    geo: z.array(z.object({ type: z.enum(["country", "region", "city"]), key: z.string().trim().min(1).max(40), name: z.string().max(120) })).min(1, "Escolha ao menos um local.").max(50),
    ageMin: z.number().int().min(13, "Idade mínima: 13."),
    ageMax: z.number().int().max(65, "Idade máxima: 65."),
    gender: z.enum(["all", "1", "2"]),
    interests: z.array(z.object({ id: z.string().min(1), name: z.string().max(120) })).max(100),
    advantage: z.boolean(),
    platforms: z.array(z.enum(["facebook", "instagram", "audience_network", "messenger"])),
  }).refine((f) => f.ageMax >= f.ageMin, { message: "A idade máxima não pode ser menor que a mínima.", path: ["ageMax"] }),
});

// chaves que o formulário controla; o resto do preset original (ex.: exclusões, públicos personalizados) é preservado ao editar
const GERENCIADAS = ["geo_locations", "age_min", "age_max", "genders", "flexible_spec", "targeting_automation", "publisher_platforms"];
// shortcut: flexible_spec é substituído por inteiro (só interesses); comportamentos/demografia do preset original se perdem ao editar
export function mesclar(original: Record<string, unknown> | null, form: TForm): Record<string, unknown> {
  const resto = Object.fromEntries(Object.entries(original ?? {}).filter(([k]) => !GERENCIADAS.includes(k)));
  const built = buildTargeting(form);
  // geo_locations: mantém location_types etc.; países/regiões/cidades vêm só do formulário
  const { countries, regions, cities, ...geoExtra } = ((original?.geo_locations ?? {}) as Json);
  void countries; void regions; void cities;
  return { ...resto, ...built, geo_locations: { ...geoExtra, ...(built.geo_locations as Json) } };
}

type Json = Record<string, unknown>;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const keyOf = (v: unknown) => String(typeof v === "object" && v ? (v as Json).key : v);

export function paraForm(data: Json): TForm {
  const g = (data.geo_locations ?? {}) as Json;
  const geo: Geo[] = [
    ...arr(g.countries).map((k) => ({ type: "country" as const, key: String(k), name: String(k) })),
    ...arr(g.regions).map((k) => ({ type: "region" as const, key: keyOf(k), name: String((k as Json)?.name ?? keyOf(k)) })),
    ...arr(g.cities).map((k) => ({ type: "city" as const, key: keyOf(k), name: String((k as Json)?.name ?? keyOf(k)) })),
  ];
  const gs = arr(data.genders);
  const genero = gs.length === 1 ? gs[0] : null; // [1,2] = todos
  return {
    geo, ageMin: Number(data.age_min) || defaultTForm.ageMin, ageMax: Number(data.age_max) || defaultTForm.ageMax,
    gender: genero === 1 ? "1" : genero === 2 ? "2" : "all",
    interests: arr(data.flexible_spec).flatMap((s) => arr((s as Json)?.interests)).map((i) => ({ id: String((i as Json).id), name: String((i as Json).name ?? (i as Json).id) })),
    advantage: Number(((data.targeting_automation ?? {}) as Json).advantage_audience) === 1,
    platforms: arr(data.publisher_platforms).map(String),
  };
}

// colunas da tabela
export function resumo(data: Json) {
  const f = paraForm(data);
  const paises = f.geo.filter((x) => x.type === "country").map((x) => x.name);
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
