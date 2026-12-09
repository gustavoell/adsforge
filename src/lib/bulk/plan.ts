import { randomUUID } from "node:crypto";
import { formatMinor } from "@/lib/naming";
import { toMinorUnits } from "@/lib/meta/money";
import type { PlannedItem } from "./expand";

// ---------- contas selecionáveis ----------
// Motivo pelo qual a conta não pode ser usada no criador (null = pode).
export function accountBlock(a: { connection_id: string | null; status: string | null; archived?: boolean }, podeAgir: boolean): string | null {
  if (a.archived) return "Conta arquivada";
  if (!a.connection_id) return "Sem conexão";
  // "sumiu" (Não atualizada) não bloqueia, como na referência: o selo cinza já avisa no seletor
  if (a.status !== "ativa" && a.status !== "sumiu") return `Status da conta: ${a.status ?? "desconhecido"}`;
  if (!podeAgir) return "Sem permissão para criar nesta conta";
  return null;
}

// ---------- linhas de bulk_items ----------
export type ItemRow = {
  id: string; job_id: string; ad_account_id: string; level: PlannedItem["level"];
  parent_id: string | null; seq: number; name: string; payload: Record<string, unknown>;
  status?: "done"; fb_id?: string; // campanha já existente na Meta: nasce concluída para liberar os filhos
};

// seq = posição na saída do expand; parent_id vem do mapa chave -> id (pai sempre vem antes do filho)
export function buildItemRows(jobId: string, items: PlannedItem[], newId: () => string = randomUUID): Record<PlannedItem["level"], ItemRow[]> {
  const ids = new Map<string, string>();
  // linhas de formato misto (com/sem status e fb_id): o supabase-js preenche as chaves ausentes com null no insert em lote, o que é seguro aqui
  const out: Record<PlannedItem["level"], ItemRow[]> = { campaign: [], adset: [], ad: [] };
  items.forEach((it, seq) => {
    const parent = it.parentKey ? ids.get(it.parentKey) : null;
    if (it.parentKey && !parent) throw new Error(`Item ${it.key} aponta para um pai inexistente`);
    const id = newId();
    ids.set(it.key, id);
    out[it.level].push({ id, job_id: jobId, ad_account_id: it.adAccountId, level: it.level, parent_id: parent ?? null, seq, name: it.name, payload: it.payload, ...(it.fbId ? { status: "done" as const, fb_id: it.fbId } : {}) });
  });
  return out;
}

// ---------- orçamento na moeda da conta ----------
// arredonda para 2 casas antes de formatar; formatMinor espera unidades menores
export function formatBudget(amount: number, currency: string): string {
  return formatMinor(toMinorUnits(Math.round(amount * 100) / 100, currency), currency);
}

// ---------- segmentação a partir do formulário ----------
// country: país da região/cidade/bairro (vem da busca; usado no DSA); country_group: continente/grupo da Meta ("worldwide", "europe"…)
export type Geo = { type: "country" | "region" | "city" | "country_group" | "neighborhood"; key: string; name: string; country?: string };
export type TForm = {
  geo: Geo[]; ageMin: number; ageMax: number; gender: "all" | "1" | "2";
  interests: { id: string; name: string }[]; advantage: boolean; platforms: string[]; // platforms vazio = posicionamentos automáticos
  // opcionais: rascunhos e públicos antigos não os têm
  excludedGeo?: Geo[]; locales?: { id: number; name: string }[];
  behaviors?: { id: string; name: string }[]; // comportamentos (aba ao lado de Interesses)
  // só de rascunhos e públicos antigos: a Meta descontinuou as exclusões detalhadas e o buildTargeting as ignora
  excludedInterests?: { id: string; name: string }[]; excludedBehaviors?: { id: string; name: string }[];
  ageRange?: [number, number]; // faixa sugerida: só vale com Advantage+
  devices?: ("mobile" | "desktop")[]; // ausente/vazio = todos
  os?: "all" | "android" | "ios"; wifiOnly?: boolean; // sistema e Wi-Fi só existem em celular
  positions?: Partial<Record<"facebook" | "instagram" | "audience_network" | "messenger", string[]>>; // posicionamentos manuais por plataforma: presente = manual (mesmo vazio)
};
export const defaultTForm: TForm = { geo: [{ type: "country", key: "BR", name: "Brasil" }], ageMin: 18, ageMax: 65, gender: "all", interests: [], advantage: false, platforms: [] };

const geoSpec = (list: Geo[]) => {
  const of = (type: Geo["type"]) => list.filter((g) => g.type === type);
  const item = (g: Geo) => ({ key: g.key, name: g.name, ...(g.country ? { country: g.country } : {}) });
  return {
    ...(of("country").length ? { countries: of("country").map((g) => g.key) } : {}),
    ...(of("region").length ? { regions: of("region").map(item) } : {}),
    ...(of("city").length ? { cities: of("city").map(item) } : {}),
    ...(of("neighborhood").length ? { neighborhoods: of("neighborhood").map(item) } : {}),
    ...(of("country_group").length ? { country_groups: of("country_group").map((g) => g.key) } : {}),
  };
};

type Item = { id: string; name: string };
const lista = (interests?: Item[], behaviors?: Item[]) => ({
  ...(interests?.length ? { interests: interests.map(({ id, name }) => ({ id, name })) } : {}),
  ...(behaviors?.length ? { behaviors: behaviors.map(({ id, name }) => ({ id, name })) } : {}),
});

export function buildTargeting(t: TForm): Record<string, unknown> {
  const mobileOnly = (!!t.os && t.os !== "all") || !!t.wifiOnly; // sistema móvel e Wi-Fi exigem celular
  const devices = mobileOnly ? ["mobile"] : t.devices?.length === 1 ? t.devices : null;
  return {
    geo_locations: geoSpec(t.geo),
    ...(t.excludedGeo?.length ? { excluded_geo_locations: geoSpec(t.excludedGeo) } : {}),
    age_min: t.ageMin,
    age_max: t.ageMax,
    ...(t.advantage && t.ageRange ? { age_range: t.ageRange } : {}),
    ...(t.gender !== "all" ? { genders: [Number(t.gender)] } : {}),
    ...(t.locales?.length ? { locales: t.locales.map((l) => l.id) } : {}),
    // interesses e comportamentos no mesmo bloco do flexible_spec (dentro do bloco a Meta junta com OU)
    ...(t.interests.length || t.behaviors?.length ? { flexible_spec: [lista(t.interests, t.behaviors)] } : {}),
    targeting_automation: { advantage_audience: t.advantage ? 1 : 0 },
    // manual: plataformas e as posições de cada uma (*_positions; sem nada marcado vai [] e a validação barra); sem `positions`, só as plataformas
    ...(t.positions
      ? { publisher_platforms: t.platforms, ...Object.fromEntries(t.platforms.map((p) => [`${p}_positions`, t.positions?.[p as keyof NonNullable<TForm["positions"]>] ?? []])) }
      : t.platforms.length ? { publisher_platforms: t.platforms } : {}),
    ...(devices ? { device_platforms: devices } : {}),
    ...(t.os === "android" ? { user_os: ["Android"] } : t.os === "ios" ? { user_os: ["iOS"] } : {}),
    ...(t.wifiOnly ? { wireless_carrier: ["Wifi"] } : {}),
  };
}

export const temExclusoesDetalhadas = (t: TForm) => !!(t.excludedInterests?.length || t.excludedBehaviors?.length);

// Ajustes do conjunto para a Meta, aplicados também a rascunhos e públicos salvos antigos (o targeting deles não passa pelo buildTargeting):
// - `exclusions` (interesses/comportamentos excluídos) foi removido pela Meta e dá erro ao criar o conjunto; excluded_custom_audiences continua valendo;
// - desde a v27, conjunto novo de vendas restrito a sistema/dispositivo móvel liga "Alcançar mais pessoas em outros dispositivos móveis" quando
//   individual_setting.device falta; `device: 0` mantém a restrição escolhida. Só vendas sem categoria especial: nos demais a Meta não liga a
//   expansão e a configuração não existe para categorias especiais, então mandar o campo só arriscaria erro.
export function targetingParaMeta(t: Record<string, unknown>, c: { objective: string; specialAdCategories?: string[] }): Record<string, unknown> {
  const out = { ...t };
  delete out.exclusions;
  const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const plataformas = lista(out.device_platforms);
  const restrito = lista(out.user_os).length > 0 || (plataformas.length > 0 && plataformas.every((p) => p === "mobile"));
  if (!restrito || c.objective !== "OUTCOME_SALES" || c.specialAdCategories?.length) return out;
  const objeto = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const auto = objeto(out.targeting_automation);
  const individual = objeto(auto.individual_setting);
  if ("device" in individual) return out; // escolha explícita (ex.: público salvo com device: 1) é respeitada
  return { ...out, targeting_automation: { ...auto, individual_setting: { ...individual, device: 0 } } };
}

// pré-seleciona o pixel nas outras contas (ainda sem pixel) cuja lista contém o mesmo pixel
export function propagatePixel<A extends { adAccountId: string; pixelId?: string }>(accounts: A[], pixelsOf: (id: string) => string[], from: string, pixelId: string | undefined): A[] {
  return accounts.map((a) => (a.adAccountId === from ? { ...a, pixelId } : pixelId && !a.pixelId && pixelsOf(a.adAccountId).includes(pixelId) ? { ...a, pixelId } : a));
}

// grupos na ordem do número do grupo; dentro, na ordem da seleção
export function groupsOf(creatives: string[], groupOf: Record<string, number>): string[][] {
  const nums = [...new Set(creatives.map((c) => groupOf[c] ?? 1))].sort((a, b) => a - b);
  return nums.map((n) => creatives.filter((c) => (groupOf[c] ?? 1) === n));
}
