import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const st = vi.hoisted(() => ({
  me: { userId: "U1", role: "dono", allowedAccountIds: new Set<string>() },
  graph: vi.fn(),
  paged: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "c1", kind: "user", name: "P", fb_business_id: null, token_enc: "x", app_secret_enc: null, app_id: null } }) }) }) }) }),
}));
vi.mock("@/lib/crypto", () => ({ decrypt: () => "TOKEN" }));
vi.mock("@/lib/meta/client", async (orig) => ({ ...(await orig<typeof import("@/lib/meta/client")>()), graph: st.graph, graphPaged: st.paged }));

import { createProductSetAction, createProductAction, updateProductAction, deleteCatalogAction, listProductsAction } from "@/app/(app)/catalogo/actions";
import {
  toCents, productCount, productsState, availabilityLabel, productSetFilter, productToForm, EMPTY_PRODUCT_FORM, feedInterval, noMatchMessage, parsePrice,
  productParams, priceText, bmLabel, productStatus, feedType, validateProduct, emptyCount,
} from "@/app/(app)/catalogo/detail-logic";
import { groupByBm, filterPixelCatalogs, mergeCatalogs, type PixelCatalog } from "@/app/(app)/pixels/pixel-rules";
import { listProducts, readCatalog } from "@/lib/meta/catalogs";

const CONN = "00000000-0000-4000-8000-000000000001";
const ctx = { connectionId: CONN, catalogId: "555" };
const a = { id: "c1", kind: "user", name: "P", businessId: null, token: "T", appSecret: undefined };

describe("catalog detail rules", () => {
  it("product status and stock", () => {
    expect(productStatus("approved")).toBe("approved");
    expect(productStatus("")).toBe("no_review");
    expect(productStatus("coisa")).toBe("no_review");
    expect(availabilityLabel("in_stock")).toBe("Em estoque");
    expect(availabilityLabel("out of stock")).toBe("Sem estoque");
    expect(availabilityLabel(undefined)).toBeNull();
  });

  it("reads the price formatted by Meta and shows the sale", () => {
    expect(parsePrice("R$1.234,56")).toBe(1234.56);
    expect(parsePrice("$1,234.56")).toBe(1234.56);
    expect(parsePrice("12.90 BRL")).toBe(12.9);
    expect(parsePrice("1,234")).toBe(1234);
    expect(parsePrice("")).toBeNull();
    expect(priceText("R$20,00", "R$15,00")).toEqual({ current: "R$15,00", full: "R$20,00" });
    expect(priceText("R$20,00", "R$25,00")).toEqual({ current: "R$20,00", full: null });
    expect(priceText(undefined, "R$1,00")).toBeNull();
  });

  it("cents from what the user types", () => {
    expect(toCents("12,90")).toBe(1290);
    expect(toCents("12.9")).toBe(1290);
    expect(toCents("1.234,56")).toBe(123456);
    expect(toCents("R$ 7")).toBe(700);
    expect(toCents("12,3,4")).toBeNull();
    expect(toCents("abc")).toBeNull();
  });

  it("list state in the reference order", () => {
    const base = { loaded: 0, failed: false, loading: false, hasNext: false, filterActive: false };
    expect(productsState({ ...base, loaded: 3, failed: true })).toBe("lista");
    expect(productsState({ ...base, failed: true, loading: true })).toBe("erro");
    expect(productsState({ ...base, loading: true })).toBe("carregando");
    expect(productsState({ ...base, hasNext: true, filterActive: true })).toBe("continuar");
    expect(productsState({ ...base, filterActive: true })).toBe("semAchado");
    expect(productsState(base)).toBe("vazio");
  });

  it("no-match search texts and counters", () => {
    expect(noMatchMessage({ q: "x", status: "" })).toBe("Nenhum produto com esse nome ou código.");
    expect(noMatchMessage({ q: "", status: "rejected" })).toBe("Nenhum produto com situação Rejeitado.");
    expect(noMatchMessage({ q: "x", status: "approved", readCount: 50 })).toBe("Nenhum produto com esse nome ou código e situação Aprovado nos 50 carregados.");
    expect(productCount(50, 120)).toBe("Mostrando 50 de 120 produtos");
    expect(productCount(60, 10)).toBe("Mostrando 60 de 60 produtos");
    expect(productCount(1, null)).toBe("1 produto carregado");
    expect(emptyCount(0, "conjunto", "conjuntos")).toBe("0 conjuntos neste catálogo");
    expect(emptyCount(1, "fonte de dados", "fontes de dados")).toBe("1 fonte de dados neste catálogo");
    expect(feedType({ interval: "DAILY" })).toBe("Programada");
    expect(feedType(undefined)).toBe("Envio manual");
    expect(feedInterval("hourly")).toBe("A cada hora");
    expect(bmLabel("BM Loja")).toBe("BM Loja");
    expect(bmLabel("Loja")).toBe("BM Loja");
  });

  it("validates the new and the edited product", () => {
    expect(validateProduct(EMPTY_PRODUCT_FORM)).toBe("Falta: nome, link da página, preço, imagem");
    const ok = { ...EMPTY_PRODUCT_FORM, name: "A", link: "https://loja.com/a", price: "10", image: "https://loja.com/a.jpg" };
    expect(validateProduct(ok)).toBeNull();
    expect(validateProduct({ ...ok, price: "dez" })).toBe("Preço inválido");
    expect(validateProduct({ ...ok, link: "loja.com" })).toMatch(/http/);
    expect(validateProduct({ ...EMPTY_PRODUCT_FORM, price: "" }, false)).toBeNull();
  });

  it("Meta parameters: create sends everything; edit only what changed", () => {
    const f = { ...EMPTY_PRODUCT_FORM, name: "A", link: "https://l.com", price: "12,90", image: "https://l.com/i.jpg", retailerId: "SKU1" };
    expect(productParams(f)).toMatchObject({ name: "A", url: "https://l.com", price: 1290, currency: "BRL", image_url: "https://l.com/i.jpg", retailer_id: "SKU1", availability: "in stock" });
    expect(String(productParams({ ...f, retailerId: "" }).retailer_id)).toMatch(/^af_/);
    const base = productToForm({ name: "A", url: "https://l.com", price: "R$12,90", currency: "BRL", image_url: "https://l.com/i.jpg", retailer_id: "SKU1", availability: "in_stock" });
    expect(base.price).toBe("12,90");
    expect(productParams(base, base)).toEqual({});
    expect(productParams({ ...base, name: "B", description: "" }, base)).toEqual({ name: "B" });
    expect(productParams({ ...base, price: "13" }, base)).toEqual({ price: 1300, currency: "BRL" });
  });

  it("product set filter by retailer ids", () => {
    expect(productSetFilter([{ retailer_id: "a" }, { retailer_id: "a" }, { retailer_id: " " }, {}])).toEqual({ filter: { retailer_id: { is_any: ["a"] } }, missingRetailerId: 2 });
  });
});

describe("Pixel Catalogs tab", () => {
  const c = (id: string, bmId: string, pixels?: PixelCatalog["pixels"]): PixelCatalog => ({ id, name: `Cat ${id}`, bmId, bmName: `BM ${bmId}`, products: 1, pixels });
  it("merges without duplicates, filters matching pixel and groups by BM", () => {
    const rows = mergeCatalogs([[c("1", "b1"), c("2", "b2", [])], [c("1", "b1", [{ id: "99", name: "Pixel Loja" }])]]);
    expect(rows.map((r) => r.id)).toEqual(["1", "2"]);
    expect(rows[0].pixels).toHaveLength(1);
    expect(filterPixelCatalogs(rows, { q: "pixel loja", bm: "", withoutPixel: false }).map((r) => r.id)).toEqual(["1"]);
    expect(filterPixelCatalogs(rows, { q: "99", bm: "", withoutPixel: false }).map((r) => r.id)).toEqual(["1"]);
    expect(filterPixelCatalogs(rows, { q: "", bm: "", withoutPixel: true }).map((r) => r.id)).toEqual(["2"]);
    expect(filterPixelCatalogs(rows, { q: "", bm: "b2", withoutPixel: false }).map((r) => r.id)).toEqual(["2"]);
    expect(groupByBm(rows).map((g) => [g.id, g.catalogs.length])).toEqual([["b1", 1], ["b2", 1]]);
  });
});

describe("Meta: catalog reading", () => {
  beforeEach(() => { st.graph.mockReset(); st.paged.mockReset(); });

  it("readCatalog reads without pixels when Meta rejects the field", async () => {
    st.graph.mockRejectedValueOnce(new MetaError("x", 100, "invalid", "x")).mockResolvedValueOnce({ id: "555", name: "Loja", product_count: 3, business: { id: "b1", name: "BM" } });
    expect(await readCatalog(a, "555")).toEqual({ id: "555", name: "Loja", products: 3, bm: { id: "b1", name: "BM" } });
    expect(st.graph.mock.calls[1][2].params.fields).not.toMatch(/external_event_sources/);
  });

  it("listProducts retries without videos/errors and sends the search filter", async () => {
    st.graph.mockRejectedValueOnce(new MetaError("x", 100, "invalid", "x")).mockResolvedValueOnce({ data: [{ id: "1" }], paging: { next: "u", cursors: { after: "C" } } });
    expect(await listProducts(a, "555", { q: "tenis" })).toEqual({ items: [{ id: "1" }], after: "C" });
    const p = st.graph.mock.calls[1][2].params;
    expect(p.fields).not.toMatch(/videos/);
    expect(p.filter).toEqual({ or: [{ name: { i_contains: "tenis" } }, { retailer_id: { i_contains: "tenis" } }] });
  });

  it("token error becomes MetaError (auth)", async () => {
    st.graph.mockRejectedValueOnce(new MetaError("x", 190, "auth", "x"));
    await expect(readCatalog(a, "555")).rejects.toMatchObject({ kind: "auth" });
  });
});

describe("detail actions", () => {
  beforeEach(() => { st.graph.mockReset(); st.paged.mockReset(); st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() }; });

  it("listProductsAction filters the status in the page read and translates the error", async () => {
    st.graph.mockResolvedValueOnce({ data: [{ id: "1", review_status: "approved" }, { id: "2", review_status: "" }] });
    const r = await listProductsAction({ ...ctx, status: "no_review" });
    expect(r).toMatchObject({ ok: true, readCount: 2, after: null });
    expect(r.ok && r.items.map((p) => p.id)).toEqual(["2"]);
    st.graph.mockRejectedValueOnce(new MetaError("x", 190, "auth", "x"));
    expect(await listProductsAction(ctx)).toEqual({ ok: false, error: "Perfil expirado; reconecte em Perfis Facebook." });
  });

  it("only the owner writes; invalid data does not call Meta", async () => {
    st.me = { ...st.me, role: "gestor" };
    expect(await createProductSetAction({ ...ctx, name: "X", codigos: ["a"] })).toEqual({ ok: false, error: "Só o dono pode mudar catálogos." });
    st.me = { ...st.me, role: "dono" };
    expect(await createProductAction({ ...ctx, fields: { name: "A" } })).toEqual({ ok: false, error: "Confira os campos do produto." });
    expect(await updateProductAction({ ...ctx, productId: "1", fields: { image_url: "javascript:alert(1)" } })).toEqual({ ok: false, error: "Confira os campos do produto." });
    expect(await updateProductAction({ ...ctx, productId: "1", fields: { retailer_id: "x" } })).toEqual({ ok: false, error: "Confira os campos do produto." });
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("createProductSetAction sends the is_any filter", async () => {
    st.graph.mockResolvedValueOnce({ id: "77" });
    expect(await createProductSetAction({ ...ctx, name: " Verão ", codigos: ["a", "b"] })).toEqual({ ok: true, id: "77" });
    const [, path, opts] = st.graph.mock.calls[0];
    expect(path).toBe("555/product_sets");
    expect(opts.params).toEqual({ name: "Verão", filter: { retailer_id: { is_any: ["a", "b"] } } });
  });

  it("deleteCatalogAction checks the name read from Meta before deleting", async () => {
    st.graph.mockResolvedValue({ id: "555", name: "Loja" });
    expect(await deleteCatalogAction({ ...ctx, confirmation: "Outra" })).toEqual({ ok: false, error: "O nome digitado não confere." });
    expect(st.graph.mock.calls.every((c) => (c[2]?.method ?? "GET") === "GET")).toBe(true);
    expect(await deleteCatalogAction({ ...ctx, confirmation: "Loja" })).toEqual({ ok: true });
    expect(st.graph.mock.calls.at(-1)![2].method).toBe("DELETE");
  });
});
