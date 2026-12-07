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
import type { Catalogo } from "./catalog-rules";
import { graph, graphPaged, MetaError, type GraphOpts } from "./client";
import { erroNosso } from "./erros";

export const MAX_BMS = 30; // shortcut: uma chamada de catálogos por BM; acima disso, filtre por BM na Meta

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

// token da conexão (só no servidor); null = conexão não existe neste app ou segredo ilegível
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

// usuário do sistema: as BMs gravadas na sincronização (o nome da conexão agora é um apelido)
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

// pixels conectados vêm de external_event_sources; se a Meta recusar o campo, busca sem ele
export async function listCatalogs(a: ConnAuth, bm: { id: string; name: string }): Promise<Catalogo[]> {
  const get = (fields: string) => gpAuth<Raw>(a, `${bm.id}/owned_product_catalogs`, { fields, limit: 100 });
  let raw: Raw[];
  let comPixels = true;
  try {
    raw = await get("id,name,product_count,external_event_sources{id,name}");
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    comPixels = false;
    raw = await get("id,name,product_count");
  }
  return raw.map((c) => ({
    id: c.id, name: c.name ?? c.id, bmId: bm.id, bmName: bm.name, products: c.product_count ?? null,
    ...(comPixels ? { pixels: (c.external_event_sources?.data ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id })) } : {}),
  }));
}

export async function createCatalog(a: ConnAuth, businessId: string, name: string): Promise<string> {
  const r = await gAuth<{ id: string }>(a, `${businessId}/owned_product_catalogs`, { method: "POST", params: { name }, proxy: a.proxy });
  return r.id;
}

// ---- detalhe do catálogo (lido da Meta a cada abertura; nada vai para o banco) ----

export type CatalogoInfo = { id: string; name: string; products: number | null; bm: { id: string; name: string } | null; pixels?: { id: string; name: string }[] };
type RawInfo = Raw & { business?: { id: string; name?: string } };

// se a Meta recusar external_event_sources, lê sem ele (pixels = undefined: "Pixels não lidos")
export async function readCatalog(a: ConnAuth, id: string): Promise<CatalogoInfo> {
  const get = (fields: string) => gAuth<RawInfo>(a, id, { params: { fields }, proxy: a.proxy });
  let r: RawInfo;
  let comPixels = true;
  try {
    r = await get("id,name,product_count,business{id,name},external_event_sources{id,name}");
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    comPixels = false;
    r = await get("id,name,product_count,business{id,name}");
  }
  return {
    id: r.id ?? id, name: r.name ?? id, products: r.product_count ?? null,
    bm: r.business ? { id: r.business.id, name: r.business.name ?? r.business.id } : null,
    ...(comPixels ? { pixels: (r.external_event_sources?.data ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id })) } : {}),
  };
}

export type ProdutoMeta = {
  id: string; name?: string; retailer_id?: string; image_url?: string; url?: string; price?: string; sale_price?: string; currency?: string;
  availability?: string; review_status?: string; errors?: { title?: string; description?: string }[]; videos?: { data?: unknown[] } | unknown[];
  description?: string; brand?: string; condition?: string; additional_image_urls?: string[];
};
const CAMPOS_PRODUTO = "id,name,retailer_id,image_url,url,price,sale_price,currency,availability,review_status,description,brand,condition,additional_image_urls";

// uma página (50) com cursor; busca por nome ou código no servidor da Meta; se a Meta recusar videos/errors, lê sem eles
export async function listProducts(a: ConnAuth, catalogId: string, opts: { q?: string; after?: string | null } = {}): Promise<{ items: ProdutoMeta[]; after: string | null }> {
  const q = opts.q?.trim();
  const params = (fields: string) => ({
    fields, limit: 50, ...(opts.after ? { after: opts.after } : {}),
    ...(q ? { filter: { or: [{ name: { i_contains: q } }, { retailer_id: { i_contains: q } }] } } : {}),
  });
  type Pagina = { data?: ProdutoMeta[]; paging?: { next?: string; cursors?: { after?: string } } };
  const get = (fields: string) => gAuth<Pagina>(a, `${catalogId}/products`, { params: params(fields), proxy: a.proxy });
  let r: Pagina;
  try {
    r = await get(`${CAMPOS_PRODUTO},errors,videos`);
  } catch (e) {
    if (!(e instanceof MetaError && e.kind === "invalid")) throw e;
    r = await get(CAMPOS_PRODUTO);
  }
  return { items: r.data ?? [], after: r.paging?.next ? r.paging.cursors?.after ?? null : null };
}

export const readProduct = (a: ConnAuth, id: string) =>
  gAuth<ProdutoMeta>(a, id, { params: { fields: CAMPOS_PRODUTO }, proxy: a.proxy });

export type ConjuntoMeta = { id: string; name?: string; product_count?: number };
export const listProductSets = (a: ConnAuth, catalogId: string) =>
  gpAuth<ConjuntoMeta>(a, `${catalogId}/product_sets`, { fields: "id,name,product_count", limit: 100 });

export type FonteMeta = { id: string; name?: string; product_count?: number; schedule?: { interval?: string }; latest_upload?: { start_time?: string; end_time?: string } };
export const listProductFeeds = (a: ConnAuth, catalogId: string) =>
  gpAuth<FonteMeta>(a, `${catalogId}/product_feeds`, { fields: "id,name,product_count,schedule{interval},latest_upload{start_time,end_time}", limit: 100 });

const escrever = (a: ConnAuth, path: string, method: "POST" | "DELETE", params?: Record<string, unknown>) =>
  gAuth<{ id?: string; success?: boolean }>(a, path, { method, params, proxy: a.proxy });

export const renameCatalog = (a: ConnAuth, id: string, name: string) => escrever(a, id, "POST", { name });
export const deleteCatalog = (a: ConnAuth, id: string) => escrever(a, id, "DELETE");
export const deleteProduct = (a: ConnAuth, id: string) => escrever(a, id, "DELETE");
export const deleteProductSet = (a: ConnAuth, id: string) => escrever(a, id, "DELETE");
export const updateProduct = (a: ConnAuth, id: string, campos: Record<string, unknown>) => escrever(a, id, "POST", campos);
export async function createProduct(a: ConnAuth, catalogId: string, campos: Record<string, unknown>): Promise<string> {
  return (await escrever(a, `${catalogId}/products`, "POST", campos)).id ?? "";
}
export async function createProductSet(a: ConnAuth, catalogId: string, name: string, filter: unknown): Promise<string> {
  return (await escrever(a, `${catalogId}/product_sets`, "POST", { name, filter })).id ?? "";
}

// ---- versões do produto por idioma (Localized Catalog) ----
// leitura: GET /{item_id}/override_details?type=language
// https://developers.facebook.com/documentation/ads-commerce/catalog/localized-catalog/localized-catalog-setup/overrides-api
// escrita: POST /{catalog_id}/localized_items_batch (item_type PRODUCT_ITEM, localization LANGUAGE)
// https://developers.facebook.com/documentation/ads-commerce/marketing-api/reference/product-catalog/localized_items_batch

export type IdiomaProduto = { codigo: string; titulo: string; descricao: string; link: string; marca: string };
type ValoresIdioma = Record<string, unknown> | { name?: string; value?: unknown }[];
type RawOverride = { type?: string; key?: string; values?: ValoresIdioma };

// a doc mostra values como objeto e, na tabela, como lista de {name, value}; aceita os dois
function valoresDe(v: ValoresIdioma | undefined): Record<string, unknown> {
  if (Array.isArray(v)) return Object.fromEntries(v.filter((x) => x?.name).map((x) => [x.name as string, x.value]));
  return v ?? {};
}
const texto = (...vs: unknown[]) => String(vs.find((v) => typeof v === "string" && v) ?? "");

export async function readProductLanguages(a: ConnAuth, productId: string): Promise<IdiomaProduto[]> {
  const r = await gAuth<{ data?: RawOverride[]; override_details?: RawOverride[] }>(a, `${productId}/override_details`, { params: { type: "language" }, ...(a.proxy ? { proxy: a.proxy } : {}) });
  return (r.data ?? r.override_details ?? [])
    .filter((o) => o.key && (o.type ?? "language").toLowerCase() === "language")
    .map((o) => {
      const v = valoresDe(o.values);
      // a leitura devolve name/url (campos do item); a escrita usa title/link (campos do feed)
      return { codigo: o.key!, titulo: texto(v.title, v.name), descricao: texto(v.description), link: texto(v.link, v.url), marca: texto(v.brand) };
    });
}

type ResultadoLote = { handles?: string[]; validation_status?: { retailer_id?: string; errors?: { message?: string }[] }[] };

// salvar = UPDATE só com os campos preenchidos; remover = DELETE (só o id), como manda a doc
export function pedidosIdiomas(retailerId: string, salvar: IdiomaProduto[], remover: string[]) {
  const loc = (codigo: string) => ({ type: "LANGUAGE", value: codigo });
  return [
    ...salvar.map((i) => {
      const data: Record<string, string> = { id: retailerId };
      if (i.titulo.trim()) data.title = i.titulo.trim();
      if (i.descricao.trim()) data.description = i.descricao.trim();
      if (i.link.trim()) data.link = i.link.trim();
      if (i.marca.trim()) data.brand = i.marca.trim();
      return { method: "UPDATE", data, localization: loc(i.codigo) };
    }),
    ...remover.map((codigo) => ({ method: "DELETE", data: { id: retailerId }, localization: loc(codigo) })),
  ];
}

// shortcut: a Meta processa o lote em segundo plano e não consultamos /check_batch_request_status; erros de validação voltam já aqui
export async function saveProductLanguages(a: ConnAuth, catalogId: string, retailerId: string, salvar: IdiomaProduto[], remover: string[]): Promise<void> {
  const requests = pedidosIdiomas(retailerId, salvar, remover);
  if (!requests.length) return;
  const r = await gAuth<ResultadoLote>(a, `${catalogId}/localized_items_batch`, { method: "POST", params: { item_type: "PRODUCT_ITEM", requests }, ...(a.proxy ? { proxy: a.proxy } : {}) });
  const erros = (r.validation_status ?? []).flatMap((s) => s.errors ?? []);
  if (erros.length) throw erroNosso("invalid", "O Facebook recusou a versão em outro idioma. Confira o link e os textos de cada idioma.");
  if (!r.handles?.length) throw erroNosso("unknown", "O Facebook não aceitou as versões em outros idiomas. Tente de novo.");
}
