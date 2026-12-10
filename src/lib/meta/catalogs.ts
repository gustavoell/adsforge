import "server-only";
import { loadConnectionProxyById, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import { admin } from "@/lib/supabase/admin";
import {
  loadConnectionAppsWithSecrets,
  markAppFailure,
  markAppUsed,
  metaFailureReason,
  resolveConnectionCredentials,
  withAppFallback,
  type AppCredential,
  type ConnectionAppsDb,
} from "./connection-apps";
import type { CatalogListItem } from "./catalog-rules";
import { graph, graphPaged, MetaError, type GraphOpts } from "./client";
import { localError } from "./errors";

export const MAX_BMS = 30; // shortcut: one catalogs call per BM; beyond that, filter by BM at Meta

export type ConnAuth = {
  id: string;
  kind: string;
  name: string;
  businessId: string | null;
  token: string;
  appSecret: string | undefined;
  proxy?: ProxyConfig | null;
  apps?: AppCredential[];
};

// connection token (server only); null = connection doesn't exist in this app or unreadable secret
export async function connectionAuth(id: string): Promise<ConnAuth | null> {
  const sbAdmin = admin();
  const { data: c } = await sbAdmin.from("connections").select("id,kind,name,fb_business_id,token_enc,app_secret_enc,app_id,status,last_error").eq("id", id).maybeSingle();
  if (!c) return null;
  const proxy = await loadConnectionProxyById(sbAdmin as unknown as ProxyDbLike, c.id as string);
  try {
    const db = sbAdmin as unknown as ConnectionAppsDb;
    const apps = await loadConnectionAppsWithSecrets(db, c.id as string);
    const { credentials } = resolveConnectionCredentials(apps, {
      id: c.id as string,
      kind: c.kind as string,
      name: (c.name as string | null) ?? null,
      token_enc: c.token_enc as string,
      app_secret_enc: (c.app_secret_enc as string | null) ?? null,
      app_id: (c.app_id as string | null) ?? null,
      status: (c.status as string | null) ?? null,
      last_error: (c.last_error as string | null) ?? null,
    });
    if (!credentials.length) return null;
    const picked = credentials[0];
    if (picked.id) {
      await markAppUsed(db, picked.id).catch(() => {});
    }
    return {
      id: c.id as string,
      kind: c.kind as string,
      name: c.name as string,
      businessId: (c.fb_business_id as string | null) ?? null,
      token: picked.token,
      appSecret: picked.appSecret,
      proxy,
      apps: credentials,
    };
  } catch {
    return null;
  }
}

async function runWithAuth<T>(
  a: ConnAuth,
  fn: (token: string, appSecret: string | undefined) => Promise<T>,
): Promise<T> {
  if (!a.apps?.length) return fn(a.token, a.appSecret);
  const db = admin() as unknown as ConnectionAppsDb;
  return withAppFallback(a.apps, (cred) => fn(cred.token, cred.appSecret), {
    onSuccess: async (cred) => {
      if (cred.id) await markAppUsed(db, cred.id).catch(() => {});
    },
    onFailure: async (cred, err) => {
      if (!cred.id) return;
      const { kind, message } = metaFailureReason(err);
      await markAppFailure(db, cred.id, kind, message).catch(() => {});
    },
  });
}

const gAuth = <T>(a: ConnAuth, path: string, opts: Omit<GraphOpts, "appSecret"> = {}) =>
  runWithAuth(a, (token, appSecret) => graph<T>(token, path, { ...opts, appSecret }));

const gpAuth = <T>(a: ConnAuth, path: string, params: Record<string, unknown> = {}) =>
  runWithAuth(a, (token, appSecret) => graphPaged<T>(token, path, params, { appSecret, proxy: a.proxy }));

// system user: the BMs saved by the sync (the connection name is now a nickname)
export async function listBusinesses(a: ConnAuth): Promise<{ id: string; name: string }[]> {
  if (a.kind === "system_user") {
    const { data } = await admin().from("businesses").select("fb_business_id,name").eq("connection_id", a.id);
    const bms = (data ?? []).map((b) => ({ id: b.fb_business_id as string, name: b.name as string }));
    return bms.length ? bms.slice(0, MAX_BMS) : a.businessId ? [{ id: a.businessId, name: a.name }] : [];
  }
  const bms = await gpAuth<{ id: string; name: string }>(a, "me/businesses", { fields: "id,name", limit: 100 });
  return bms.slice(0, MAX_BMS);
}

type Raw = { id: string; name?: string; product_count?: number; external_event_sources?: { data?: { id: string; name?: string }[] } };

// connected pixels come from external_event_sources; if Meta rejects the field, fetch without it
export async function listCatalogs(a: ConnAuth, bm: { id: string; name: string }): Promise<CatalogListItem[]> {
  const get = (fields: string) => gpAuth<Raw>(a, `${bm.id}/owned_product_catalogs`, { fields, limit: 100 });
  let raw: Raw[];
  let withPixels = true;
  try {
    raw = await get("id,name,product_count,external_event_sources{id,name}");
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    withPixels = false;
    raw = await get("id,name,product_count");
  }
  return raw.map((c) => ({
    id: c.id, name: c.name ?? c.id, bmId: bm.id, bmName: bm.name, products: c.product_count ?? null,
    ...(withPixels ? { pixels: (c.external_event_sources?.data ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id })) } : {}),
  }));
}

export async function createCatalog(a: ConnAuth, businessId: string, name: string): Promise<string> {
  const r = await gAuth<{ id: string }>(a, `${businessId}/owned_product_catalogs`, { method: "POST", params: { name }, proxy: a.proxy });
  return r.id;
}

// ---- catalog detail (read from Meta on every open; nothing goes to the database) ----

export type CatalogInfo = { id: string; name: string; products: number | null; bm: { id: string; name: string } | null; pixels?: { id: string; name: string }[] };
type RawInfo = Raw & { business?: { id: string; name?: string } };

// if Meta rejects external_event_sources, read without it (pixels = undefined: "Pixels não lidos")
export async function readCatalog(a: ConnAuth, id: string): Promise<CatalogInfo> {
  const get = (fields: string) => gAuth<RawInfo>(a, id, { params: { fields }, proxy: a.proxy });
  let r: RawInfo;
  let withPixels = true;
  try {
    r = await get("id,name,product_count,business{id,name},external_event_sources{id,name}");
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    withPixels = false;
    r = await get("id,name,product_count,business{id,name}");
  }
  return {
    id: r.id ?? id, name: r.name ?? id, products: r.product_count ?? null,
    bm: r.business ? { id: r.business.id, name: r.business.name ?? r.business.id } : null,
    ...(withPixels ? { pixels: (r.external_event_sources?.data ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id })) } : {}),
  };
}

export type MetaProduct = {
  id: string; name?: string; retailer_id?: string; image_url?: string; url?: string; price?: string; sale_price?: string; currency?: string;
  availability?: string; review_status?: string; errors?: { title?: string; description?: string }[]; videos?: { data?: unknown[] } | unknown[];
  description?: string; brand?: string; condition?: string; additional_image_urls?: string[];
};
const PRODUCT_FIELDS = "id,name,retailer_id,image_url,url,price,sale_price,currency,availability,review_status,description,brand,condition,additional_image_urls";

// one page (50) with a cursor; search by name or code on Meta's server; if Meta rejects videos/errors, read without them
export async function listProducts(a: ConnAuth, catalogId: string, opts: { q?: string; after?: string | null } = {}): Promise<{ items: MetaProduct[]; after: string | null }> {
  const q = opts.q?.trim();
  const params = (fields: string) => ({
    fields, limit: 50, ...(opts.after ? { after: opts.after } : {}),
    ...(q ? { filter: { or: [{ name: { i_contains: q } }, { retailer_id: { i_contains: q } }] } } : {}),
  });
  type ProductPage = { data?: MetaProduct[]; paging?: { next?: string; cursors?: { after?: string } } };
  const get = (fields: string) => gAuth<ProductPage>(a, `${catalogId}/products`, { params: params(fields), proxy: a.proxy });
  let r: ProductPage;
  try {
    r = await get(`${PRODUCT_FIELDS},errors,videos`);
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    r = await get(PRODUCT_FIELDS);
  }
  return { items: r.data ?? [], after: r.paging?.next ? r.paging.cursors?.after ?? null : null };
}

export const readProduct = (a: ConnAuth, id: string) =>
  gAuth<MetaProduct>(a, id, { params: { fields: PRODUCT_FIELDS }, proxy: a.proxy });

export type MetaProductSet = { id: string; name?: string; product_count?: number };
export const listProductSets = (a: ConnAuth, catalogId: string) =>
  gpAuth<MetaProductSet>(a, `${catalogId}/product_sets`, { fields: "id,name,product_count", limit: 100 });

export type MetaProductFeed = { id: string; name?: string; product_count?: number; schedule?: { interval?: string }; latest_upload?: { start_time?: string; end_time?: string } };
export const listProductFeeds = (a: ConnAuth, catalogId: string) =>
  gpAuth<MetaProductFeed>(a, `${catalogId}/product_feeds`, { fields: "id,name,product_count,schedule{interval},latest_upload{start_time,end_time}", limit: 100 });

const write = (a: ConnAuth, path: string, method: "POST" | "DELETE", params?: Record<string, unknown>) =>
  gAuth<{ id?: string; success?: boolean }>(a, path, { method, params, proxy: a.proxy });

export const renameCatalog = (a: ConnAuth, id: string, name: string) => write(a, id, "POST", { name });
export const deleteCatalog = (a: ConnAuth, id: string) => write(a, id, "DELETE");
export const deleteProduct = (a: ConnAuth, id: string) => write(a, id, "DELETE");
export const deleteProductSet = (a: ConnAuth, id: string) => write(a, id, "DELETE");
export const updateProduct = (a: ConnAuth, id: string, fields: Record<string, unknown>) => write(a, id, "POST", fields);
export async function createProduct(a: ConnAuth, catalogId: string, fields: Record<string, unknown>): Promise<string> {
  return (await write(a, `${catalogId}/products`, "POST", fields)).id ?? "";
}
export async function createProductSet(a: ConnAuth, catalogId: string, name: string, filter: unknown): Promise<string> {
  return (await write(a, `${catalogId}/product_sets`, "POST", { name, filter })).id ?? "";
}

// ---- product versions per language (Localized Catalog) ----
// read: GET /{item_id}/override_details?type=language
// https://developers.facebook.com/documentation/ads-commerce/catalog/localized-catalog/localized-catalog-setup/overrides-api
// write: POST /{catalog_id}/localized_items_batch (item_type PRODUCT_ITEM, localization LANGUAGE)
// https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/product-catalog/localized_items_batch

export type ProductLanguage = { code: string; title: string; description: string; link: string; brand: string };
type LanguageValues = Record<string, unknown> | { name?: string; value?: unknown }[];
type RawOverride = { type?: string; key?: string; values?: LanguageValues };

// the docs show values as an object and, in the table, as a list of {name, value}; accepts both
function valuesOf(v: LanguageValues | undefined): Record<string, unknown> {
  if (Array.isArray(v)) return Object.fromEntries(v.filter((x) => x?.name).map((x) => [x.name as string, x.value]));
  return v ?? {};
}
const firstText = (...vs: unknown[]) => String(vs.find((v) => typeof v === "string" && v) ?? "");

export async function readProductLanguages(a: ConnAuth, productId: string): Promise<ProductLanguage[]> {
  const r = await gAuth<{ data?: RawOverride[]; override_details?: RawOverride[] }>(a, `${productId}/override_details`, { params: { type: "language" }, ...(a.proxy ? { proxy: a.proxy } : {}) });
  return (r.data ?? r.override_details ?? [])
    .filter((o) => o.key && (o.type ?? "language").toLowerCase() === "language")
    .map((o) => {
      const v = valuesOf(o.values);
      // the read returns name/url (item fields); the write uses title/link (feed fields)
      return { code: o.key!, title: firstText(v.title, v.name), description: firstText(v.description), link: firstText(v.link, v.url), brand: firstText(v.brand) };
    });
}

type BatchResult = { handles?: string[]; validation_status?: { retailer_id?: string; errors?: { message?: string }[] }[] };

// toSave = UPDATE with only the filled fields; toRemove = DELETE (id only), as the docs say
export function languageRequests(retailerId: string, toSave: ProductLanguage[], toRemove: string[]) {
  const loc = (code: string) => ({ type: "LANGUAGE", value: code });
  return [
    ...toSave.map((i) => {
      const data: Record<string, string> = { id: retailerId };
      if (i.title.trim()) data.title = i.title.trim();
      if (i.description.trim()) data.description = i.description.trim();
      if (i.link.trim()) data.link = i.link.trim();
      if (i.brand.trim()) data.brand = i.brand.trim();
      return { method: "UPDATE", data, localization: loc(i.code) };
    }),
    ...toRemove.map((code) => ({ method: "DELETE", data: { id: retailerId }, localization: loc(code) })),
  ];
}

// shortcut: Meta processes the batch in the background and we don't query /check_batch_request_status; validation errors come back right here
export async function saveProductLanguages(a: ConnAuth, catalogId: string, retailerId: string, toSave: ProductLanguage[], toRemove: string[]): Promise<void> {
  const requests = languageRequests(retailerId, toSave, toRemove);
  if (!requests.length) return;
  const r = await gAuth<BatchResult>(a, `${catalogId}/localized_items_batch`, { method: "POST", params: { item_type: "PRODUCT_ITEM", requests }, ...(a.proxy ? { proxy: a.proxy } : {}) });
  const errors = (r.validation_status ?? []).flatMap((s) => s.errors ?? []);
  if (errors.length) throw localError("invalid", "O Facebook recusou a versão em outro idioma. Confira o link e os textos de cada idioma.");
  if (!r.handles?.length) throw localError("unknown", "O Facebook não aceitou as versões em outros idiomas. Tente de novo.");
}
