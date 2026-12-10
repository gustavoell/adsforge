"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { catalogErrorMessage, validateCatalogName } from "@/lib/meta/catalog-rules";
import {
  connectionAuth, createCatalog, createProduct, createProductSet, deleteCatalog, deleteProduct, deleteProductSet, listBusinesses, listProductFeeds,
  listProducts, listProductSets, readCatalog, readProduct, readProductLanguages, renameCatalog, saveProductLanguages, updateProduct, type ConnAuth,
  type MetaProductFeed, type ProductLanguage, type MetaProduct,
} from "@/lib/meta/catalogs";
import { MetaError } from "@/lib/meta/client";
import { metaErrorMessage } from "@/lib/meta/errors";
import { productSetFilter, productToForm, productParams, productStatus, PRODUCT_STATUSES, type ProductStatus } from "./detail-logic";

export type CatalogResult = { ok: true; id: string } | { ok: false; error: string };
type SimpleResult = { ok: true } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

export async function createCatalogAction(input: { connectionId: string; businessId: string; name: string }): Promise<CatalogResult> {
  const me = await requireMember();
  if (me.role !== "dono") return fail("Só o dono pode criar catálogos.");
  const p = z.object({ connectionId: z.uuid(), businessId: z.string().regex(/^\d+$/), name: z.string() }).safeParse(input);
  if (!p.success) return fail("Dados inválidos.");
  const nameError = validateCatalogName(p.data.name);
  if (nameError) return fail(nameError);
  const name = p.data.name.trim();
  const a = await connectionAuth(p.data.connectionId);
  if (!a) return fail("Perfil não encontrado.");
  let id: string;
  try {
    // the BM must be one the profile can see
    if (!(await listBusinesses(a)).some((b) => b.id === p.data.businessId)) return fail("Esta BM não pertence ao perfil escolhido.");
    id = await createCatalog(a, p.data.businessId, name);
  } catch (e) {
    const error = catalogErrorMessage(e);
    await logActivity({ action: "catalogo.criar", targetType: "catalog", result: "erro", detail: { bm: p.data.businessId, nome: name, erro: error } });
    return fail(error);
  }
  await logActivity({ action: "catalogo.criar", targetType: "catalog", targetId: id, result: "ok", detail: { bm: p.data.businessId, nome: name, conexao: a.id } });
  return { ok: true, id };
}

// ---- catalog detail (everything read from and written to Meta; nothing goes to the database) ----

const ID = z.string().regex(/^\d{1,25}$/);
const Target = z.object({ connectionId: z.uuid(), catalogId: ID });
type Ctx = { a: ConnAuth; catalogId: string };

// read: any member (like the list); write: owner only
async function resolveContext(input: unknown, write: boolean): Promise<Ctx | string> {
  const me = await requireMember();
  if (write && me.role !== "dono") return "Só o dono pode mudar catálogos.";
  const p = Target.safeParse(input);
  if (!p.success) return "Dados inválidos.";
  const a = await connectionAuth(p.data.connectionId);
  return a ? { a, catalogId: p.data.catalogId } : "Perfil não encontrado.";
}

// logs the activity and translates the Meta error
async function run<T>(action: string, targetId: string, detail: Record<string, unknown>, fn: () => Promise<T>, translate = catalogErrorMessage): Promise<{ ok: true; v: T } | { ok: false; error: string }> {
  try {
    const v = await fn();
    await logActivity({ action, targetType: "catalog", targetId, result: "ok", detail });
    return { ok: true, v };
  } catch (e) {
    const error = translate(e);
    await logActivity({ action, targetType: "catalog", targetId, result: "erro", detail: { ...detail, erro: error } });
    return { ok: false, error };
  }
}

export type CatalogProduct = MetaProduct & { status: ProductStatus; reasons: string[]; video: boolean };
export type ProductSet = { id: string; name: string; products: number | null };
export type ReadResult<T> = ({ ok: true } & T) | { ok: false; error: string };

// one page; the status is filtered over the page read (shortcut: Meta does not filter by review_status; hence "Buscar nos próximos")
export async function listProductsAction(input: { connectionId: string; catalogId: string; q?: string; status?: string; after?: string | null }): Promise<ReadResult<{ items: CatalogProduct[]; readCount: number; after: string | null }>> {
  const c = await resolveContext(input, false);
  if (typeof c === "string") return fail(c);
  const statusFilter = (PRODUCT_STATUSES as string[]).includes(input.status ?? "") ? input.status : "";
  const q = typeof input.q === "string" ? input.q.slice(0, 200) : "";
  const after = typeof input.after === "string" && input.after.length < 500 ? input.after : null;
  try {
    const r = await listProducts(c.a, c.catalogId, { q, after });
    const items: CatalogProduct[] = r.items.map((p) => ({
      ...p, status: productStatus(p.review_status), video: Array.isArray(p.videos) ? p.videos.length > 0 : !!p.videos?.data?.length,
      reasons: (p.errors ?? []).map((e) => e.title || e.description || "").filter(Boolean),
    }));
    return { ok: true, items: statusFilter ? items.filter((p) => p.status === statusFilter) : items, readCount: r.items.length, after: r.after };
  } catch (e) {
    return fail(catalogErrorMessage(e));
  }
}

export async function listProductSetsAction(input: { connectionId: string; catalogId: string }): Promise<ReadResult<{ items: ProductSet[] }>> {
  const c = await resolveContext(input, false);
  if (typeof c === "string") return fail(c);
  try {
    return { ok: true, items: (await listProductSets(c.a, c.catalogId)).map((s) => ({ id: s.id, name: s.name ?? s.id, products: s.product_count ?? null })) };
  } catch (e) {
    return fail(catalogErrorMessage(e));
  }
}

export async function listFeedsAction(input: { connectionId: string; catalogId: string }): Promise<ReadResult<{ items: MetaProductFeed[] }>> {
  const c = await resolveContext(input, false);
  if (typeof c === "string") return fail(c);
  try {
    return { ok: true, items: await listProductFeeds(c.a, c.catalogId) };
  } catch (e) {
    return fail(catalogErrorMessage(e));
  }
}

export async function renameCatalogAction(input: { connectionId: string; catalogId: string; name: string }): Promise<SimpleResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  const error = validateCatalogName(String(input.name ?? ""));
  if (error) return fail(error);
  const name = input.name.trim();
  const r = await run("catalogo.renomear", c.catalogId, { nome: name, conexao: c.a.id }, () => renameCatalog(c.a, c.catalogId, name));
  return r.ok ? { ok: true } : r;
}

// checks the typed name against the name read from Meta right now
export async function deleteCatalogAction(input: { connectionId: string; catalogId: string; confirmation: string }): Promise<SimpleResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  let name: string;
  try {
    name = (await readCatalog(c.a, c.catalogId)).name;
  } catch (e) {
    return fail(catalogErrorMessage(e));
  }
  if (String(input.confirmation ?? "").trim() !== name.trim()) return fail("O nome digitado não confere.");
  const r = await run("catalogo.excluir", c.catalogId, { nome: name, conexao: c.a.id }, () => deleteCatalog(c.a, c.catalogId));
  return r.ok ? { ok: true } : r;
}

// the product set must belong to this catalog
export async function deleteProductSetAction(input: { connectionId: string; catalogId: string; setId: string }): Promise<SimpleResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  if (!ID.safeParse(input.setId).success) return fail("Conjunto inválido.");
  try {
    if (!(await listProductSets(c.a, c.catalogId)).some((s) => s.id === input.setId)) return fail("Este conjunto não está no catálogo.");
  } catch (e) {
    return fail(catalogErrorMessage(e));
  }
  const r = await run("catalogo.conjunto.excluir", c.catalogId, { conjunto: input.setId }, () => deleteProductSet(c.a, input.setId));
  return r.ok ? { ok: true } : r;
}

export async function createProductSetAction(input: { connectionId: string; catalogId: string; name: string; codigos: string[] }): Promise<CatalogResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  const p = z.object({ name: z.string().trim().min(1).max(200), codigos: z.array(z.string().trim().min(1).max(100)).min(1).max(1000) }).safeParse(input);
  if (!p.success) return fail("Informe o nome e marque de 1 a 1000 produtos com código.");
  const { filter } = productSetFilter(p.data.codigos.map((retailer_id) => ({ retailer_id })));
  const r = await run("catalogo.conjunto.criar", c.catalogId, { nome: p.data.name, produtos: filter.retailer_id.is_any.length }, () => createProductSet(c.a, c.catalogId, p.data.name, filter));
  return r.ok ? { ok: true, id: r.v } : r;
}

const Url = z.string().trim().max(2000).regex(/^https?:\/\/\S+$/i);
const Price = z.number().int().min(0).max(1e11);
const Fields = z.object({
  retailer_id: z.string().trim().min(1).max(100), name: z.string().trim().min(1).max(200), url: Url, description: z.string().max(9999), brand: z.string().max(100),
  image_url: Url, video: z.array(z.object({ url: Url })).max(1), availability: z.enum(["in stock", "out of stock", "available for order", "preorder", "discontinued"]),
  condition: z.enum(["new", "refurbished", "used"]), price: Price, sale_price: Price, currency: z.string().regex(/^[A-Z]{3}$/), additional_image_urls: z.array(Url).max(20),
}).partial().strict();
const NewProduct = Fields.required({ retailer_id: true, name: true, url: true, image_url: true, price: true, currency: true });

export async function createProductAction(input: { connectionId: string; catalogId: string; fields: Record<string, unknown> }): Promise<CatalogResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  const p = NewProduct.safeParse(input.fields);
  if (!p.success) return fail("Confira os campos do produto.");
  // Meta requires a description: without one, the name is sent
  const fields = { ...p.data, description: p.data.description?.trim() || p.data.name };
  const r = await run("catalogo.produto.criar", c.catalogId, { codigo: fields.retailer_id, nome: fields.name }, () => createProduct(c.a, c.catalogId, fields));
  return r.ok ? { ok: true, id: r.v } : r;
}

export async function updateProductAction(input: { connectionId: string; catalogId: string; productId: string; fields: Record<string, unknown> }): Promise<SimpleResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  if (!ID.safeParse(input.productId).success) return fail("Produto inválido.");
  const p = Fields.omit({ retailer_id: true }).safeParse(input.fields);
  if (!p.success) return fail("Confira os campos do produto.");
  if (!Object.keys(p.data).length) return fail("Nada mudou");
  const r = await run("catalogo.produto.editar", c.catalogId, { produto: input.productId, campos: Object.keys(p.data) }, () => updateProduct(c.a, input.productId, p.data));
  return r.ok ? { ok: true } : r;
}

export async function deleteProductAction(input: { connectionId: string; catalogId: string; productId: string }): Promise<SimpleResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  if (!ID.safeParse(input.productId).success) return fail("Produto inválido.");
  const r = await run("catalogo.produto.excluir", c.catalogId, { produto: input.productId }, () => deleteProduct(c.a, input.productId));
  return r.ok ? { ok: true } : r;
}

// Meta does not allow changing the retailer ID: recreate with the new one and delete the old one
export async function changeRetailerIdAction(input: { connectionId: string; catalogId: string; productId: string; retailerId: string }): Promise<{ ok: true; id: string; oldKept: boolean } | { ok: false; error: string }> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  const retailerId = String(input.retailerId ?? "").trim();
  if (!ID.safeParse(input.productId).success || !retailerId || retailerId.length > 100) return fail("Dados inválidos.");
  let p: MetaProduct;
  try {
    p = await readProduct(c.a, input.productId);
  } catch (e) {
    return fail(catalogErrorMessage(e));
  }
  if (p.retailer_id === retailerId) return fail("O código novo é igual ao atual.");
  const fields = { ...productParams({ ...productToForm(p), retailerId }), description: p.description || p.name || retailerId };
  const created = await run("catalogo.produto.codigo", c.catalogId, { produto: input.productId, de: p.retailer_id, para: retailerId }, () => createProduct(c.a, c.catalogId, fields));
  if (!created.ok) return created;
  return deleteProductAction({ connectionId: input.connectionId, catalogId: c.catalogId, productId: input.productId })
    .then((r) => ({ ok: true as const, id: created.v, oldKept: !r.ok }));
}

// ---- product versions in other languages (read from and written to Meta) ----

// Meta error in Portuguese; here "invalid" means language data, not the token
function languageError(e: unknown): string {
  if (!(e instanceof MetaError) || e.raw === undefined || e.kind === "auth" || e.kind === "permission") return catalogErrorMessage(e);
  return e.kind === "invalid" ? "O Facebook recusou os dados do idioma. Confira o código do produto e os campos." : metaErrorMessage(e);
}

export async function readLanguagesAction(input: { connectionId: string; catalogId: string; productId: string }): Promise<ReadResult<{ items: ProductLanguage[] }>> {
  const c = await resolveContext(input, false);
  if (typeof c === "string") return fail(c);
  if (!ID.safeParse(input.productId).success) return fail("Produto inválido.");
  try {
    return { ok: true, items: await readProductLanguages(c.a, input.productId) };
  } catch (e) {
    return fail(languageError(e));
  }
}

const LanguageCode = z.string().regex(/^[a-z]{2,3}_[A-Z]{2}$/);
const LanguageSchema = z.object({
  code: LanguageCode, title: z.string().max(200), description: z.string().max(9999), link: z.union([z.literal(""), Url]), brand: z.string().max(100),
}).strict().refine((i) => [i.title, i.description, i.link, i.brand].some((v) => v.trim()));

// codigo = the product's retailer_id (Meta matches the language by the item id)
export async function saveLanguagesAction(input: { connectionId: string; catalogId: string; codigo: string; salvar: ProductLanguage[]; remover: string[] }): Promise<SimpleResult> {
  const c = await resolveContext(input, true);
  if (typeof c === "string") return fail(c);
  const p = z.object({ codigo: z.string().trim().min(1).max(100), salvar: z.array(LanguageSchema).max(50), remover: z.array(LanguageCode).max(50) }).safeParse(input);
  if (!p.success) return fail("Confira os idiomas: cada um precisa de ao menos um campo, e o link começa com http:// ou https://.");
  const { codigo: retailerId, salvar: save, remover: remove } = p.data;
  if (!save.length && !remove.length) return fail("Nada mudou");
  const r = await run("catalogo.produto.idiomas", c.catalogId, { codigo: retailerId, salvar: save.map((i) => i.code), remover: remove },
    () => saveProductLanguages(c.a, c.catalogId, retailerId, save, remove), languageError);
  return r.ok ? { ok: true } : r;
}
