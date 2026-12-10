// Saved audiences = 'targeting' presets in Meta's `targeting` format (tests/publicos.test.ts)
import { z } from "zod";
import { buildTargeting, defaultTForm, type Geo, type TForm } from "@/lib/bulk/plan";

// Meta's country groups with the name the reference shows (location picker and Configuração column)
export const COUNTRY_GROUPS = [["worldwide", "No mundo todo"], ["africa", "África"], ["asia", "Ásia"], ["europe", "Europa"], ["north_america", "América do Norte"], ["south_america", "América do Sul"], ["oceania", "Oceania"], ["caribbean", "Caribe"], ["central_america", "América Central"], ["mercosur", "Mercosul"], ["nafta", "NAFTA"], ["eea", "Espaço Econômico Europeu (EEE)"], ["gcc", "Conselho de Cooperação do Golfo (CCG)"], ["emerging_markets", "Mercados Emergentes"]] as const;
const GROUP_NAMES: Record<string, string> = Object.fromEntries(COUNTRY_GROUPS);

export const PLATFORMS = { facebook: "Facebook", instagram: "Instagram", audience_network: "Audience Network", messenger: "Messenger" } as const;

export const audienceSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Informe o nome do público.").max(200, "Nome longo demais."), // 200 = the wizard's "Salvar preset" limit (preset-actions.ts)
  form: z.object({
    // groups and neighborhoods come from the wizard, which doesn't limit locations (the cap only stops abuse); country (the location's country) decides the DSA
    geo: z.array(z.object({ type: z.enum(["country", "region", "city", "country_group", "neighborhood"]), key: z.string().trim().min(1).max(40), name: z.string().max(120), country: z.string().max(10).optional() })).min(1, "Escolha ao menos um local.").max(1000, "Máximo de 1000 locais."),
    ageMin: z.number().int().min(13, "Idade mínima: 13."),
    ageMax: z.number().int().max(65, "Idade máxima: 65."),
    gender: z.enum(["all", "1", "2"]),
    interests: z.array(z.object({ id: z.string().min(1), name: z.string().max(120) })).max(100),
    behaviors: z.array(z.object({ id: z.string().min(1), name: z.string().max(120) })).max(100).optional(), // from the wizard: the form doesn't show it, but must not delete it
    advantage: z.boolean(),
    platforms: z.array(z.enum(["facebook", "instagram", "audience_network", "messenger"])),
  }).refine((f) => f.ageMax >= f.ageMin, { message: "A idade máxima não pode ser menor que a mínima.", path: ["ageMax"] }),
});

// keys the form controls; the rest of the original preset (e.g. exclusions, custom audiences) is preserved on edit
const MANAGED_KEYS = ["geo_locations", "age_min", "age_max", "genders", "flexible_spec", "targeting_automation", "publisher_platforms"];
// shortcut: flexible_spec is rebuilt as a single block, with interests and behaviors; demographics etc. from the original preset are lost on edit
export function mergeTargeting(original: Record<string, unknown> | null, form: TForm): Record<string, unknown> {
  const built = buildTargeting(form);
  const platforms = (built.publisher_platforms ?? []) as string[];
  // *_positions of removed platforms (all of them, in Automatic) are dropped; those of remaining ones keep the positions chosen in the wizard
  const rest = omit(original, (k) => MANAGED_KEYS.includes(k) || Object.keys(PLATFORMS).some((p) => k === `${p}_positions` && !platforms.includes(p)));
  // geo_locations: keeps location_types etc.; the locations come only from the form
  return { ...rest, ...built, geo_locations: { ...omit(original?.geo_locations, (k) => GEO_KEYS.includes(k)), ...(built.geo_locations as Json) } };
}

type Json = Record<string, unknown>;
const GEO_KEYS = ["countries", "regions", "cities", "neighborhoods", "country_groups"]; // the ones toForm reads
const omit = (o: unknown, excluded: (k: string) => boolean): Json => Object.fromEntries(Object.entries((o ?? {}) as Json).filter(([k]) => !excluded(k)));
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const keyOf = (v: unknown) => String(typeof v === "object" && v ? (v as Json).key : v);

const geoOf = (type: "region" | "city" | "neighborhood") => (k: unknown): Geo => {
  const c = (k as Json)?.country;
  return { type, key: keyOf(k), name: String((k as Json)?.name ?? keyOf(k)), ...(c ? { country: String(c) } : {}) };
};
// Meta only stores the country code; the name comes from the browser/Node itself ("BR" -> "Brasil")
const countryName = (k: string) => { try { return new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(k) ?? k; } catch { return k; } };
const geosOf = (o: unknown): Geo[] => {
  const g = (o ?? {}) as Json;
  return [
    ...arr(g.country_groups).map((k) => ({ type: "country_group" as const, key: String(k), name: String(k) })),
    ...arr(g.countries).map((k) => ({ type: "country" as const, key: String(k), name: countryName(String(k)) })),
    ...arr(g.regions).map(geoOf("region")),
    ...arr(g.cities).map(geoOf("city")),
    ...arr(g.neighborhoods).map(geoOf("neighborhood")),
  ];
};
const itemsOf = (v: unknown) => arr(v).map((i) => ({ id: String((i as Json).id), name: String((i as Json).name ?? (i as Json).id) }));

// inverse of buildTargeting: the wizard opens a saved audience (or an old job without _ui) with the form matching what goes to Meta
export function toForm(data: Json): TForm {
  const gs = arr(data.genders);
  const gender = gs.length === 1 ? gs[0] : null; // [1,2] = all
  const items = (k: "interests" | "behaviors") => itemsOf(arr(data.flexible_spec).flatMap((s) => arr((s as Json)?.[k])));
  const ex = (data.exclusions ?? {}) as Json;
  const platforms = arr(data.publisher_platforms).map(String);
  // manual = some platform *_positions, or the empty list (manual placement with nothing checked); platforms only = old draft
  const manual = Object.keys(PLATFORMS).some((p) => `${p}_positions` in data) || (Array.isArray(data.publisher_platforms) && !platforms.length);
  const ageRange = arr(data.age_range).map(Number);
  const os = arr(data.user_os).map(String);
  return {
    geo: geosOf(data.geo_locations), ageMin: Number(data.age_min) || defaultTForm.ageMin, ageMax: Number(data.age_max) || defaultTForm.ageMax,
    gender: gender === 1 ? "1" : gender === 2 ? "2" : "all",
    interests: items("interests"),
    behaviors: items("behaviors"),
    advantage: Number(((data.targeting_automation ?? {}) as Json).advantage_audience) === 1,
    platforms: platforms,
    ...(data.excluded_geo_locations ? { excludedGeo: geosOf(data.excluded_geo_locations) } : {}),
    // shortcut: Meta only stores the language id; the card shows the number until someone picks the language again
    ...(arr(data.locales).length ? { locales: arr(data.locales).map((id) => ({ id: Number(id), name: String(id) })) } : {}),
    ...(arr(ex.interests).length ? { excludedInterests: itemsOf(ex.interests) } : {}),
    ...(arr(ex.behaviors).length ? { excludedBehaviors: itemsOf(ex.behaviors) } : {}),
    ...(ageRange.length === 2 ? { ageRange: ageRange as [number, number] } : {}),
    ...(arr(data.device_platforms).length ? { devices: arr(data.device_platforms).map(String) as ("mobile" | "desktop")[] } : {}),
    ...(os[0] === "Android" ? { os: "android" as const } : os[0] === "iOS" ? { os: "ios" as const } : {}),
    ...(arr(data.wireless_carrier).includes("Wifi") ? { wifiOnly: true } : {}),
    ...(manual ? { positions: Object.fromEntries(platforms.map((p) => [p, arr(data[`${p}_positions`]).map(String)])) } : {}),
  };
}

// the list's Configuração column, as in the reference: locations by type (" · "), then minimum age and languages (" • ")
export function configSummary(data: Json): string {
  const g = (data.geo_locations ?? {}) as Json;
  const firstThree = (v: unknown[]) => v.slice(0, 3).map((x) => String((x as Json)?.name || keyOf(x))).join(", ") + (v.length > 3 ? ` +${v.length - 3}` : "");
  const places = [
    arr(g.countries).join(", "),
    arr(g.country_groups).map((k) => GROUP_NAMES[String(k)] ?? String(k)).join(", "),
    arr(g.regions).length ? firstThree(arr(g.regions)) : "",
    arr(g.cities).length ? firstThree(arr(g.cities)) : "",
  ].filter(Boolean);
  const n = arr(data.locales).length;
  const parts = [places.join(" · "), data.age_min ? `${data.age_min}+ anos` : "", n ? `${n} ${n === 1 ? "idioma" : "idiomas"}` : ""].filter(Boolean);
  return parts.join(" • ") || "Sem configurações";
}

// searchGeo results come as "type:key"
export function parseGeoKey(k: string): { type: Geo["type"]; key: string } | null {
  const [type, ...rest] = k.split(":");
  return (type === "country" || type === "region" || type === "city") && rest.length ? { type, key: rest.join(":") } : null;
}
