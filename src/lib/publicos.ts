// Públicos salvos = presets 'targeting' no formato `targeting` da Meta (tests/publicos.test.ts)
import { z } from "zod";
import { buildTargeting, defaultTForm, type Geo, type TForm } from "@/lib/bulk/plan";

// grupos de países da Meta com o nome que a referência mostra (seletor de locais e coluna Configuração)
export const GRUPOS = [["worldwide", "No mundo todo"], ["africa", "África"], ["asia", "Ásia"], ["europe", "Europa"], ["north_america", "América do Norte"], ["south_america", "América do Sul"], ["oceania", "Oceania"], ["caribbean", "Caribe"], ["central_america", "América Central"], ["mercosur", "Mercosul"], ["nafta", "NAFTA"], ["eea", "Espaço Econômico Europeu (EEE)"], ["gcc", "Conselho de Cooperação do Golfo (CCG)"], ["emerging_markets", "Mercados Emergentes"]] as const;
const NOME_GRUPO: Record<string, string> = Object.fromEntries(GRUPOS);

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

const local = (type: "region" | "city" | "neighborhood") => (k: unknown): Geo => {
  const c = (k as Json)?.country;
  return { type, key: keyOf(k), name: String((k as Json)?.name ?? keyOf(k)), ...(c ? { country: String(c) } : {}) };
};
// a Meta só guarda o código do país; o nome vem do próprio navegador/Node ("BR" -> "Brasil")
const pais = (k: string) => { try { return new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(k) ?? k; } catch { return k; } };
const locaisDe = (o: unknown): Geo[] => {
  const g = (o ?? {}) as Json;
  return [
    ...arr(g.country_groups).map((k) => ({ type: "country_group" as const, key: String(k), name: String(k) })),
    ...arr(g.countries).map((k) => ({ type: "country" as const, key: String(k), name: pais(String(k)) })),
    ...arr(g.regions).map(local("region")),
    ...arr(g.cities).map(local("city")),
    ...arr(g.neighborhoods).map(local("neighborhood")),
  ];
};
const itensDe = (v: unknown) => arr(v).map((i) => ({ id: String((i as Json).id), name: String((i as Json).name ?? (i as Json).id) }));

// inverso do buildTargeting: o assistente abre um público salvo (ou um lote antigo sem _ui) com o formulário igual ao que vai para a Meta
export function paraForm(data: Json): TForm {
  const gs = arr(data.genders);
  const genero = gs.length === 1 ? gs[0] : null; // [1,2] = todos
  const itens = (k: "interests" | "behaviors") => itensDe(arr(data.flexible_spec).flatMap((s) => arr((s as Json)?.[k])));
  const ex = (data.exclusions ?? {}) as Json;
  const plataformas = arr(data.publisher_platforms).map(String);
  // manual = alguma *_positions de plataforma, ou a lista vazia (posicionamento manual sem nada marcado); só plataformas = rascunho antigo
  const manual = Object.keys(PLATFORMS).some((p) => `${p}_positions` in data) || (Array.isArray(data.publisher_platforms) && !plataformas.length);
  const faixa = arr(data.age_range).map(Number);
  const os = arr(data.user_os).map(String);
  return {
    geo: locaisDe(data.geo_locations), ageMin: Number(data.age_min) || defaultTForm.ageMin, ageMax: Number(data.age_max) || defaultTForm.ageMax,
    gender: genero === 1 ? "1" : genero === 2 ? "2" : "all",
    interests: itens("interests"),
    behaviors: itens("behaviors"),
    advantage: Number(((data.targeting_automation ?? {}) as Json).advantage_audience) === 1,
    platforms: plataformas,
    ...(data.excluded_geo_locations ? { excludedGeo: locaisDe(data.excluded_geo_locations) } : {}),
    // shortcut: a Meta só guarda o id do idioma; a ficha mostra o número até alguém reescolher o idioma
    ...(arr(data.locales).length ? { locales: arr(data.locales).map((id) => ({ id: Number(id), name: String(id) })) } : {}),
    ...(arr(ex.interests).length ? { excludedInterests: itensDe(ex.interests) } : {}),
    ...(arr(ex.behaviors).length ? { excludedBehaviors: itensDe(ex.behaviors) } : {}),
    ...(faixa.length === 2 ? { ageRange: faixa as [number, number] } : {}),
    ...(arr(data.device_platforms).length ? { devices: arr(data.device_platforms).map(String) as ("mobile" | "desktop")[] } : {}),
    ...(os[0] === "Android" ? { os: "android" as const } : os[0] === "iOS" ? { os: "ios" as const } : {}),
    ...(arr(data.wireless_carrier).includes("Wifi") ? { wifiOnly: true } : {}),
    ...(manual ? { positions: Object.fromEntries(plataformas.map((p) => [p, arr(data[`${p}_positions`]).map(String)])) } : {}),
  };
}

// coluna Configuração da lista, como na referência: locais por tipo (" · "), depois idade mínima e idiomas (" • ")
export function configuracao(data: Json): string {
  const g = (data.geo_locations ?? {}) as Json;
  const ate3 = (v: unknown[]) => v.slice(0, 3).map((x) => String((x as Json)?.name || keyOf(x))).join(", ") + (v.length > 3 ? ` +${v.length - 3}` : "");
  const locais = [
    arr(g.countries).join(", "),
    arr(g.country_groups).map((k) => NOME_GRUPO[String(k)] ?? String(k)).join(", "),
    arr(g.regions).length ? ate3(arr(g.regions)) : "",
    arr(g.cities).length ? ate3(arr(g.cities)) : "",
  ].filter(Boolean);
  const n = arr(data.locales).length;
  const partes = [locais.join(" · "), data.age_min ? `${data.age_min}+ anos` : "", n ? `${n} ${n === 1 ? "idioma" : "idiomas"}` : ""].filter(Boolean);
  return partes.join(" • ") || "Sem configurações";
}

// resultado de searchGeo vem como "tipo:chave"
export function parseGeoKey(k: string): { type: Geo["type"]; key: string } | null {
  const [type, ...rest] = k.split(":");
  return (type === "country" || type === "region" || type === "city") && rest.length ? { type, key: rest.join(":") } : null;
}
