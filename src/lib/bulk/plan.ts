import { randomUUID } from "node:crypto";
import { formatMinor } from "@/lib/naming";
import { toMinorUnits } from "@/lib/meta/money";
import type { PlannedItem } from "./expand";

// ---------- selectable accounts ----------
// Reason the account can't be used in the builder (null = it can).
export function accountBlock(a: { connection_id: string | null; status: string | null; archived?: boolean }, allowed: boolean): string | null {
  if (a.archived) return "Conta arquivada";
  if (!a.connection_id) return "Sem conexão";
  // "sumiu" (Não atualizada) doesn't block, as in the reference: the gray badge already warns in the picker
  if (a.status !== "ativa" && a.status !== "sumiu") return `Status da conta: ${a.status ?? "desconhecido"}`;
  if (!allowed) return "Sem permissão para criar nesta conta";
  return null;
}

// ---------- bulk_items rows ----------
export type ItemRow = {
  id: string; job_id: string; ad_account_id: string; level: PlannedItem["level"];
  parent_id: string | null; seq: number; name: string; payload: Record<string, unknown>;
  status?: "done"; fb_id?: string; // campaign already existing at Meta: born done to release its children
};

// seq = position in the expand output; parent_id comes from the key -> id map (parent always comes before child)
export function buildItemRows(jobId: string, items: PlannedItem[], newId: () => string = randomUUID): Record<PlannedItem["level"], ItemRow[]> {
  const ids = new Map<string, string>();
  // rows of mixed shape (with/without status and fb_id): supabase-js fills the missing keys with null in a bulk insert, which is safe here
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

// ---------- budget in the account currency ----------
// rounds to 2 decimals before formatting; formatMinor expects minor units
export function formatBudget(amount: number, currency: string): string {
  return formatMinor(toMinorUnits(Math.round(amount * 100) / 100, currency), currency);
}

// ---------- targeting from the form ----------
// country: country of the region/city/neighborhood (comes from search; used for DSA); country_group: Meta continent/group ("worldwide", "europe"…)
export type Geo = { type: "country" | "region" | "city" | "country_group" | "neighborhood"; key: string; name: string; country?: string };
export type TForm = {
  geo: Geo[]; ageMin: number; ageMax: number; gender: "all" | "1" | "2";
  interests: { id: string; name: string }[]; advantage: boolean; platforms: string[]; // empty platforms = automatic placements
  // optional: old drafts and audiences don't have them
  excludedGeo?: Geo[]; locales?: { id: number; name: string }[];
  behaviors?: { id: string; name: string }[]; // behaviors (tab next to Interests)
  // only from old drafts and audiences: Meta discontinued detailed exclusions and buildTargeting ignores them
  excludedInterests?: { id: string; name: string }[]; excludedBehaviors?: { id: string; name: string }[];
  ageRange?: [number, number]; // suggested range: only applies with Advantage+
  devices?: ("mobile" | "desktop")[]; // missing/empty = all
  os?: "all" | "android" | "ios"; wifiOnly?: boolean; // OS and Wi-Fi only exist on mobile
  positions?: Partial<Record<"facebook" | "instagram" | "audience_network" | "messenger", string[]>>; // manual placements per platform: present = manual (even if empty)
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
const targetingItems = (interests?: Item[], behaviors?: Item[]) => ({
  ...(interests?.length ? { interests: interests.map(({ id, name }) => ({ id, name })) } : {}),
  ...(behaviors?.length ? { behaviors: behaviors.map(({ id, name }) => ({ id, name })) } : {}),
});

export function buildTargeting(t: TForm): Record<string, unknown> {
  const mobileOnly = (!!t.os && t.os !== "all") || !!t.wifiOnly; // mobile OS and Wi-Fi require mobile
  const devices = mobileOnly ? ["mobile"] : t.devices?.length === 1 ? t.devices : null;
  return {
    geo_locations: geoSpec(t.geo),
    ...(t.excludedGeo?.length ? { excluded_geo_locations: geoSpec(t.excludedGeo) } : {}),
    age_min: t.ageMin,
    age_max: t.ageMax,
    ...(t.advantage && t.ageRange ? { age_range: t.ageRange } : {}),
    ...(t.gender !== "all" ? { genders: [Number(t.gender)] } : {}),
    ...(t.locales?.length ? { locales: t.locales.map((l) => l.id) } : {}),
    // interests and behaviors in the same flexible_spec block (within the block Meta combines with OR)
    ...(t.interests.length || t.behaviors?.length ? { flexible_spec: [targetingItems(t.interests, t.behaviors)] } : {}),
    targeting_automation: { advantage_audience: t.advantage ? 1 : 0 },
    // manual: platforms and each one's positions (*_positions; with nothing checked it sends [] and validation blocks it); without `positions`, platforms only
    ...(t.positions
      ? { publisher_platforms: t.platforms, ...Object.fromEntries(t.platforms.map((p) => [`${p}_positions`, t.positions?.[p as keyof NonNullable<TForm["positions"]>] ?? []])) }
      : t.platforms.length ? { publisher_platforms: t.platforms } : {}),
    ...(devices ? { device_platforms: devices } : {}),
    ...(t.os === "android" ? { user_os: ["Android"] } : t.os === "ios" ? { user_os: ["iOS"] } : {}),
    ...(t.wifiOnly ? { wireless_carrier: ["Wifi"] } : {}),
  };
}

export const hasDetailedExclusions = (t: TForm) => !!(t.excludedInterests?.length || t.excludedBehaviors?.length);

// Ad set adjustments for Meta, also applied to old drafts and saved audiences (their targeting doesn't go through buildTargeting):
// - `exclusions` (excluded interests/behaviors) was removed by Meta and errors when creating the ad set; excluded_custom_audiences still applies;
// - since v27, a new sales ad set restricted to mobile OS/device turns on "Alcançar mais pessoas em outros dispositivos móveis" when
//   individual_setting.device is missing; `device: 0` keeps the chosen restriction. Only sales without a special category: elsewhere Meta doesn't turn on
//   the expansion and the setting doesn't exist for special categories, so sending the field would only risk an error.
export function toMetaTargeting(t: Record<string, unknown>, c: { objective: string; specialAdCategories?: string[] }): Record<string, unknown> {
  const out = { ...t };
  delete out.exclusions;
  const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const devicePlatforms = asArray(out.device_platforms);
  const restricted = asArray(out.user_os).length > 0 || (devicePlatforms.length > 0 && devicePlatforms.every((p) => p === "mobile"));
  if (!restricted || c.objective !== "OUTCOME_SALES" || c.specialAdCategories?.length) return out;
  const asObject = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const auto = asObject(out.targeting_automation);
  const individual = asObject(auto.individual_setting);
  if ("device" in individual) return out; // an explicit choice (e.g. saved audience with device: 1) is respected
  return { ...out, targeting_automation: { ...auto, individual_setting: { ...individual, device: 0 } } };
}

// preselects the pixel in the other accounts (still without a pixel) whose list contains the same pixel
export function propagatePixel<A extends { adAccountId: string; pixelId?: string }>(accounts: A[], pixelsOf: (id: string) => string[], from: string, pixelId: string | undefined): A[] {
  return accounts.map((a) => (a.adAccountId === from ? { ...a, pixelId } : pixelId && !a.pixelId && pixelsOf(a.adAccountId).includes(pixelId) ? { ...a, pixelId } : a));
}

// groups in group-number order; within each, in selection order
export function groupsOf(creatives: string[], groupOf: Record<string, number>): string[][] {
  const nums = [...new Set(creatives.map((c) => groupOf[c] ?? 1))].sort((a, b) => a - b);
  return nums.map((n) => creatives.filter((c) => (groupOf[c] ?? 1) === n));
}
