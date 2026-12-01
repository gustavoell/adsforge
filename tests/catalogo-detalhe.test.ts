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

import { criarConjunto, criarProduto, editarProduto, excluirCatalogo, lerProdutos } from "@/app/(app)/catalogo/actions";
import {
  centavos, contagemProdutos, estadoProdutos, estoque, filtroConjunto, formDeProduto, FORM_VAZIO, intervaloFonte, mensagemSemAchado, numeroPreco,
  paramsProduto, precoTexto, rotuloBm, situacaoProduto, tipoFonte, validarProduto, vazioDe,
} from "@/app/(app)/catalogo/detalhe-logica";
import { agruparPorBm, filtrarCatalogosPx, juntarCatalogos, type CatalogoPx } from "@/app/(app)/pixels/pixel-rules";
import { listProducts, readCatalog } from "@/lib/meta/catalogs";

const CONN = "00000000-0000-4000-8000-000000000001";
const ctx = { connectionId: CONN, catalogId: "555" };
const a = { id: "c1", kind: "user", name: "P", businessId: null, token: "T", appSecret: undefined };

describe("regras do detalhe do catálogo", () => {
  it("situação e estoque do produto", () => {
    expect(situacaoProduto("approved")).toBe("approved");
    expect(situacaoProduto("")).toBe("no_review");
    expect(situacaoProduto("coisa")).toBe("no_review");
    expect(estoque("in_stock")).toBe("Em estoque");
    expect(estoque("out of stock")).toBe("Sem estoque");
    expect(estoque(undefined)).toBeNull();
  });

  it("lê preço formatado da Meta e mostra a promoção", () => {
    expect(numeroPreco("R$1.234,56")).toBe(1234.56);
    expect(numeroPreco("$1,234.56")).toBe(1234.56);
    expect(numeroPreco("12.90 BRL")).toBe(12.9);
    expect(numeroPreco("1,234")).toBe(1234);
    expect(numeroPreco("")).toBeNull();
    expect(precoTexto("R$20,00", "R$15,00")).toEqual({ atual: "R$15,00", cheio: "R$20,00" });
    expect(precoTexto("R$20,00", "R$25,00")).toEqual({ atual: "R$20,00", cheio: null });
    expect(precoTexto(undefined, "R$1,00")).toBeNull();
  });

  it("centavos do que o usuário digita", () => {
    expect(centavos("12,90")).toBe(1290);
    expect(centavos("12.9")).toBe(1290);
    expect(centavos("1.234,56")).toBe(123456);
    expect(centavos("R$ 7")).toBe(700);
    expect(centavos("12,3,4")).toBeNull();
    expect(centavos("abc")).toBeNull();
  });

  it("estado da lista na ordem da referência", () => {
    const base = { carregados: 0, falhou: false, carregando: false, temProxima: false, filtroAtivo: false };
    expect(estadoProdutos({ ...base, carregados: 3, falhou: true })).toBe("lista");
    expect(estadoProdutos({ ...base, falhou: true, carregando: true })).toBe("erro");
    expect(estadoProdutos({ ...base, carregando: true })).toBe("carregando");
    expect(estadoProdutos({ ...base, temProxima: true, filtroAtivo: true })).toBe("continuar");
    expect(estadoProdutos({ ...base, filtroAtivo: true })).toBe("semAchado");
    expect(estadoProdutos(base)).toBe("vazio");
  });

  it("textos de busca sem achado e contadores", () => {
    expect(mensagemSemAchado({ q: "x", situacao: "" })).toBe("Nenhum produto com esse nome ou código.");
    expect(mensagemSemAchado({ q: "", situacao: "rejected" })).toBe("Nenhum produto com situação Rejeitado.");
    expect(mensagemSemAchado({ q: "x", situacao: "approved", lidos: 50 })).toBe("Nenhum produto com esse nome ou código e situação Aprovado nos 50 carregados.");
    expect(contagemProdutos(50, 120)).toBe("Mostrando 50 de 120 produtos");
    expect(contagemProdutos(60, 10)).toBe("Mostrando 60 de 60 produtos");
    expect(contagemProdutos(1, null)).toBe("1 produto carregado");
    expect(vazioDe(0, "conjunto", "conjuntos")).toBe("0 conjuntos neste catálogo");
    expect(vazioDe(1, "fonte de dados", "fontes de dados")).toBe("1 fonte de dados neste catálogo");
    expect(tipoFonte({ interval: "DAILY" })).toBe("Programada");
    expect(tipoFonte(undefined)).toBe("Envio manual");
    expect(intervaloFonte("hourly")).toBe("A cada hora");
    expect(rotuloBm("BM Loja")).toBe("BM Loja");
    expect(rotuloBm("Loja")).toBe("BM Loja");
  });

  it("valida o produto novo e o editado", () => {
    expect(validarProduto(FORM_VAZIO)).toBe("Falta: nome, link da página, preço, imagem");
    const ok = { ...FORM_VAZIO, nome: "A", link: "https://loja.com/a", preco: "10", imagem: "https://loja.com/a.jpg" };
    expect(validarProduto(ok)).toBeNull();
    expect(validarProduto({ ...ok, preco: "dez" })).toBe("Preço inválido");
    expect(validarProduto({ ...ok, link: "loja.com" })).toMatch(/http/);
    expect(validarProduto({ ...FORM_VAZIO, preco: "" }, false)).toBeNull();
  });

  it("parâmetros da Meta: criar manda tudo; editar só o que mudou", () => {
    const f = { ...FORM_VAZIO, nome: "A", link: "https://l.com", preco: "12,90", imagem: "https://l.com/i.jpg", codigo: "SKU1" };
    expect(paramsProduto(f)).toMatchObject({ name: "A", url: "https://l.com", price: 1290, currency: "BRL", image_url: "https://l.com/i.jpg", retailer_id: "SKU1", availability: "in stock" });
    expect(String(paramsProduto({ ...f, codigo: "" }).retailer_id)).toMatch(/^af_/);
    const base = formDeProduto({ name: "A", url: "https://l.com", price: "R$12,90", currency: "BRL", image_url: "https://l.com/i.jpg", retailer_id: "SKU1", availability: "in_stock" });
    expect(base.preco).toBe("12,90");
    expect(paramsProduto(base, base)).toEqual({});
    expect(paramsProduto({ ...base, nome: "B", descricao: "" }, base)).toEqual({ name: "B" });
    expect(paramsProduto({ ...base, preco: "13" }, base)).toEqual({ price: 1300, currency: "BRL" });
  });

  it("filtro do conjunto pelos códigos", () => {
    expect(filtroConjunto([{ retailer_id: "a" }, { retailer_id: "a" }, { retailer_id: " " }, {}])).toEqual({ filter: { retailer_id: { is_any: ["a"] } }, semCodigo: 2 });
  });
});

describe("aba Catálogos de Pixels", () => {
  const c = (id: string, bmId: string, pixels?: CatalogoPx["pixels"]): CatalogoPx => ({ id, name: `Cat ${id}`, bmId, bmName: `BM ${bmId}`, products: 1, pixels });
  it("junta sem duplicar, filtra casando pixel e agrupa por BM", () => {
    const rows = juntarCatalogos([[c("1", "b1"), c("2", "b2", [])], [c("1", "b1", [{ id: "99", name: "Pixel Loja" }])]]);
    expect(rows.map((r) => r.id)).toEqual(["1", "2"]);
    expect(rows[0].pixels).toHaveLength(1);
    expect(filtrarCatalogosPx(rows, { q: "pixel loja", bm: "", semPixel: false }).map((r) => r.id)).toEqual(["1"]);
    expect(filtrarCatalogosPx(rows, { q: "99", bm: "", semPixel: false }).map((r) => r.id)).toEqual(["1"]);
    expect(filtrarCatalogosPx(rows, { q: "", bm: "", semPixel: true }).map((r) => r.id)).toEqual(["2"]);
    expect(filtrarCatalogosPx(rows, { q: "", bm: "b2", semPixel: false }).map((r) => r.id)).toEqual(["2"]);
    expect(agruparPorBm(rows).map((g) => [g.id, g.catalogos.length])).toEqual([["b1", 1], ["b2", 1]]);
  });
});

describe("Meta: leitura do catálogo", () => {
  beforeEach(() => { st.graph.mockReset(); st.paged.mockReset(); });

  it("readCatalog lê sem os pixels quando a Meta recusa o campo", async () => {
    st.graph.mockRejectedValueOnce(new MetaError("x", 100, "invalid", "x")).mockResolvedValueOnce({ id: "555", name: "Loja", product_count: 3, business: { id: "b1", name: "BM" } });
    expect(await readCatalog(a, "555")).toEqual({ id: "555", name: "Loja", products: 3, bm: { id: "b1", name: "BM" } });
    expect(st.graph.mock.calls[1][2].params.fields).not.toMatch(/external_event_sources/);
  });

  it("listProducts repete sem videos/errors e manda o filtro da busca", async () => {
    st.graph.mockRejectedValueOnce(new MetaError("x", 100, "invalid", "x")).mockResolvedValueOnce({ data: [{ id: "1" }], paging: { next: "u", cursors: { after: "C" } } });
    expect(await listProducts(a, "555", { q: "tenis" })).toEqual({ items: [{ id: "1" }], after: "C" });
    const p = st.graph.mock.calls[1][2].params;
    expect(p.fields).not.toMatch(/videos/);
    expect(p.filter).toEqual({ or: [{ name: { i_contains: "tenis" } }, { retailer_id: { i_contains: "tenis" } }] });
  });

  it("erro de token vira MetaError (auth)", async () => {
    st.graph.mockRejectedValueOnce(new MetaError("x", 190, "auth", "x"));
    await expect(readCatalog(a, "555")).rejects.toMatchObject({ kind: "auth" });
  });
});

describe("ações do detalhe", () => {
  beforeEach(() => { st.graph.mockReset(); st.paged.mockReset(); st.me = { userId: "U1", role: "dono", allowedAccountIds: new Set() }; });

  it("lerProdutos filtra a situação na página lida e traduz erro", async () => {
    st.graph.mockResolvedValueOnce({ data: [{ id: "1", review_status: "approved" }, { id: "2", review_status: "" }] });
    const r = await lerProdutos({ ...ctx, situacao: "no_review" });
    expect(r).toMatchObject({ ok: true, lidos: 2, after: null });
    expect(r.ok && r.items.map((p) => p.id)).toEqual(["2"]);
    st.graph.mockRejectedValueOnce(new MetaError("x", 190, "auth", "x"));
    expect(await lerProdutos(ctx)).toEqual({ ok: false, error: "Perfil expirado; reconecte em Perfis Facebook." });
  });

  it("só o dono grava; dados inválidos não chamam a Meta", async () => {
    st.me = { ...st.me, role: "gestor" };
    expect(await criarConjunto({ ...ctx, name: "X", codigos: ["a"] })).toEqual({ ok: false, error: "Só o dono pode mudar catálogos." });
    st.me = { ...st.me, role: "dono" };
    expect(await criarProduto({ ...ctx, campos: { name: "A" } })).toEqual({ ok: false, error: "Confira os campos do produto." });
    expect(await editarProduto({ ...ctx, productId: "1", campos: { image_url: "javascript:alert(1)" } })).toEqual({ ok: false, error: "Confira os campos do produto." });
    expect(await editarProduto({ ...ctx, productId: "1", campos: { retailer_id: "x" } })).toEqual({ ok: false, error: "Confira os campos do produto." });
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("criarConjunto manda o filtro is_any", async () => {
    st.graph.mockResolvedValueOnce({ id: "77" });
    expect(await criarConjunto({ ...ctx, name: " Verão ", codigos: ["a", "b"] })).toEqual({ ok: true, id: "77" });
    const [, path, opts] = st.graph.mock.calls[0];
    expect(path).toBe("555/product_sets");
    expect(opts.params).toEqual({ name: "Verão", filter: { retailer_id: { is_any: ["a", "b"] } } });
  });

  it("excluirCatalogo confere o nome lido na Meta antes de apagar", async () => {
    st.graph.mockResolvedValue({ id: "555", name: "Loja" });
    expect(await excluirCatalogo({ ...ctx, confirmacao: "Outra" })).toEqual({ ok: false, error: "O nome digitado não confere." });
    expect(st.graph.mock.calls.every((c) => (c[2]?.method ?? "GET") === "GET")).toBe(true);
    expect(await excluirCatalogo({ ...ctx, confirmacao: "Loja" })).toEqual({ ok: true });
    expect(st.graph.mock.calls.at(-1)![2].method).toBe("DELETE");
  });
});
