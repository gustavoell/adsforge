"use server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { mensagemCatalogo, validarNomeCatalogo } from "@/lib/meta/catalog-rules";
import {
  connectionAuth, createCatalog, createProduct, createProductSet, deleteCatalog, deleteProduct, deleteProductSet, listBusinesses, listProductFeeds,
  listProducts, listProductSets, readCatalog, readProduct, readProductLanguages, renameCatalog, saveProductLanguages, updateProduct, type ConnAuth,
  type FonteMeta, type IdiomaProduto, type ProdutoMeta,
} from "@/lib/meta/catalogs";
import { MetaError } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";
import { filtroConjunto, formDeProduto, paramsProduto, situacaoProduto, SITUACOES, type SituacaoProduto } from "./detalhe-logica";

export type ResultadoCatalogo = { ok: true; id: string } | { ok: false; error: string };
type Simples = { ok: true } | { ok: false; error: string };
const falha = (error: string) => ({ ok: false as const, error });

export async function criarCatalogo(input: { connectionId: string; businessId: string; name: string }): Promise<ResultadoCatalogo> {
  const me = await requireMember();
  if (me.role !== "dono") return falha("Só o dono pode criar catálogos.");
  const p = z.object({ connectionId: z.uuid(), businessId: z.string().regex(/^\d+$/), name: z.string() }).safeParse(input);
  if (!p.success) return falha("Dados inválidos.");
  const erroNome = validarNomeCatalogo(p.data.name);
  if (erroNome) return falha(erroNome);
  const name = p.data.name.trim();
  const a = await connectionAuth(p.data.connectionId);
  if (!a) return falha("Perfil não encontrado.");
  let id: string;
  try {
    // a BM precisa ser uma das que o perfil enxerga
    if (!(await listBusinesses(a)).some((b) => b.id === p.data.businessId)) return falha("Esta BM não pertence ao perfil escolhido.");
    id = await createCatalog(a, p.data.businessId, name);
  } catch (e) {
    const erro = mensagemCatalogo(e);
    await logActivity({ action: "catalogo.criar", targetType: "catalog", result: "erro", detail: { bm: p.data.businessId, nome: name, erro } });
    return falha(erro);
  }
  await logActivity({ action: "catalogo.criar", targetType: "catalog", targetId: id, result: "ok", detail: { bm: p.data.businessId, nome: name, conexao: a.id } });
  return { ok: true, id };
}

// ---- detalhe do catálogo (tudo lido e gravado na Meta; nada vai para o banco) ----

const ID = z.string().regex(/^\d{1,25}$/);
const Alvo = z.object({ connectionId: z.uuid(), catalogId: ID });
type Ctx = { a: ConnAuth; catalogId: string };

// leitura: qualquer membro (como a lista); escrita: só o dono
async function contexto(input: unknown, escrita: boolean): Promise<Ctx | string> {
  const me = await requireMember();
  if (escrita && me.role !== "dono") return "Só o dono pode mudar catálogos.";
  const p = Alvo.safeParse(input);
  if (!p.success) return "Dados inválidos.";
  const a = await connectionAuth(p.data.connectionId);
  return a ? { a, catalogId: p.data.catalogId } : "Perfil não encontrado.";
}

// registra e traduz o erro da Meta
async function rodar<T>(acao: string, alvo: string, detail: Record<string, unknown>, fn: () => Promise<T>, traduz = mensagemCatalogo): Promise<{ ok: true; v: T } | { ok: false; error: string }> {
  try {
    const v = await fn();
    await logActivity({ action: acao, targetType: "catalog", targetId: alvo, result: "ok", detail });
    return { ok: true, v };
  } catch (e) {
    const error = traduz(e);
    await logActivity({ action: acao, targetType: "catalog", targetId: alvo, result: "erro", detail: { ...detail, erro: error } });
    return { ok: false, error };
  }
}

export type Produto = ProdutoMeta & { situacao: SituacaoProduto; motivos: string[]; video: boolean };
export type Conjunto = { id: string; name: string; products: number | null };
export type Leitura<T> = ({ ok: true } & T) | { ok: false; error: string };

// uma página; a situação é filtrada sobre a página lida (shortcut: a Meta não filtra por review_status; daí o "Buscar nos próximos")
export async function lerProdutos(input: { connectionId: string; catalogId: string; q?: string; situacao?: string; after?: string | null }): Promise<Leitura<{ items: Produto[]; lidos: number; after: string | null }>> {
  const c = await contexto(input, false);
  if (typeof c === "string") return falha(c);
  const sit = (SITUACOES as string[]).includes(input.situacao ?? "") ? input.situacao : "";
  const q = typeof input.q === "string" ? input.q.slice(0, 200) : "";
  const after = typeof input.after === "string" && input.after.length < 500 ? input.after : null;
  try {
    const r = await listProducts(c.a, c.catalogId, { q, after });
    const items: Produto[] = r.items.map((p) => ({
      ...p, situacao: situacaoProduto(p.review_status), video: Array.isArray(p.videos) ? p.videos.length > 0 : !!p.videos?.data?.length,
      motivos: (p.errors ?? []).map((e) => e.title || e.description || "").filter(Boolean),
    }));
    return { ok: true, items: sit ? items.filter((p) => p.situacao === sit) : items, lidos: r.items.length, after: r.after };
  } catch (e) {
    return falha(mensagemCatalogo(e));
  }
}

export async function lerConjuntos(input: { connectionId: string; catalogId: string }): Promise<Leitura<{ items: Conjunto[] }>> {
  const c = await contexto(input, false);
  if (typeof c === "string") return falha(c);
  try {
    return { ok: true, items: (await listProductSets(c.a, c.catalogId)).map((s) => ({ id: s.id, name: s.name ?? s.id, products: s.product_count ?? null })) };
  } catch (e) {
    return falha(mensagemCatalogo(e));
  }
}

export async function lerFontes(input: { connectionId: string; catalogId: string }): Promise<Leitura<{ items: FonteMeta[] }>> {
  const c = await contexto(input, false);
  if (typeof c === "string") return falha(c);
  try {
    return { ok: true, items: await listProductFeeds(c.a, c.catalogId) };
  } catch (e) {
    return falha(mensagemCatalogo(e));
  }
}

export async function renomearCatalogo(input: { connectionId: string; catalogId: string; name: string }): Promise<Simples> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  const erro = validarNomeCatalogo(String(input.name ?? ""));
  if (erro) return falha(erro);
  const name = input.name.trim();
  const r = await rodar("catalogo.renomear", c.catalogId, { nome: name, conexao: c.a.id }, () => renameCatalog(c.a, c.catalogId, name));
  return r.ok ? { ok: true } : r;
}

// confere o nome digitado com o nome lido agora na Meta
export async function excluirCatalogo(input: { connectionId: string; catalogId: string; confirmacao: string }): Promise<Simples> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  let nome: string;
  try {
    nome = (await readCatalog(c.a, c.catalogId)).name;
  } catch (e) {
    return falha(mensagemCatalogo(e));
  }
  if (String(input.confirmacao ?? "").trim() !== nome.trim()) return falha("O nome digitado não confere.");
  const r = await rodar("catalogo.excluir", c.catalogId, { nome, conexao: c.a.id }, () => deleteCatalog(c.a, c.catalogId));
  return r.ok ? { ok: true } : r;
}

// o conjunto precisa estar neste catálogo
export async function excluirConjunto(input: { connectionId: string; catalogId: string; setId: string }): Promise<Simples> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  if (!ID.safeParse(input.setId).success) return falha("Conjunto inválido.");
  try {
    if (!(await listProductSets(c.a, c.catalogId)).some((s) => s.id === input.setId)) return falha("Este conjunto não está no catálogo.");
  } catch (e) {
    return falha(mensagemCatalogo(e));
  }
  const r = await rodar("catalogo.conjunto.excluir", c.catalogId, { conjunto: input.setId }, () => deleteProductSet(c.a, input.setId));
  return r.ok ? { ok: true } : r;
}

export async function criarConjunto(input: { connectionId: string; catalogId: string; name: string; codigos: string[] }): Promise<ResultadoCatalogo> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  const p = z.object({ name: z.string().trim().min(1).max(200), codigos: z.array(z.string().trim().min(1).max(100)).min(1).max(1000) }).safeParse(input);
  if (!p.success) return falha("Informe o nome e marque de 1 a 1000 produtos com código.");
  const { filter } = filtroConjunto(p.data.codigos.map((retailer_id) => ({ retailer_id })));
  const r = await rodar("catalogo.conjunto.criar", c.catalogId, { nome: p.data.name, produtos: filter.retailer_id.is_any.length }, () => createProductSet(c.a, c.catalogId, p.data.name, filter));
  return r.ok ? { ok: true, id: r.v } : r;
}

const Url = z.string().trim().max(2000).regex(/^https?:\/\/\S+$/i);
const Preco = z.number().int().min(0).max(1e11);
const Campos = z.object({
  retailer_id: z.string().trim().min(1).max(100), name: z.string().trim().min(1).max(200), url: Url, description: z.string().max(9999), brand: z.string().max(100),
  image_url: Url, video: z.array(z.object({ url: Url })).max(1), availability: z.enum(["in stock", "out of stock", "available for order", "preorder", "discontinued"]),
  condition: z.enum(["new", "refurbished", "used"]), price: Preco, sale_price: Preco, currency: z.string().regex(/^[A-Z]{3}$/), additional_image_urls: z.array(Url).max(20),
}).partial().strict();
const Novo = Campos.required({ retailer_id: true, name: true, url: true, image_url: true, price: true, currency: true });

export async function criarProduto(input: { connectionId: string; catalogId: string; campos: Record<string, unknown> }): Promise<ResultadoCatalogo> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  const p = Novo.safeParse(input.campos);
  if (!p.success) return falha("Confira os campos do produto.");
  // a Meta exige descrição: sem ela, vai o nome
  const campos = { ...p.data, description: p.data.description?.trim() || p.data.name };
  const r = await rodar("catalogo.produto.criar", c.catalogId, { codigo: campos.retailer_id, nome: campos.name }, () => createProduct(c.a, c.catalogId, campos));
  return r.ok ? { ok: true, id: r.v } : r;
}

export async function editarProduto(input: { connectionId: string; catalogId: string; productId: string; campos: Record<string, unknown> }): Promise<Simples> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  if (!ID.safeParse(input.productId).success) return falha("Produto inválido.");
  const p = Campos.omit({ retailer_id: true }).safeParse(input.campos);
  if (!p.success) return falha("Confira os campos do produto.");
  if (!Object.keys(p.data).length) return falha("Nada mudou");
  const r = await rodar("catalogo.produto.editar", c.catalogId, { produto: input.productId, campos: Object.keys(p.data) }, () => updateProduct(c.a, input.productId, p.data));
  return r.ok ? { ok: true } : r;
}

export async function excluirProduto(input: { connectionId: string; catalogId: string; productId: string }): Promise<Simples> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  if (!ID.safeParse(input.productId).success) return falha("Produto inválido.");
  const r = await rodar("catalogo.produto.excluir", c.catalogId, { produto: input.productId }, () => deleteProduct(c.a, input.productId));
  return r.ok ? { ok: true } : r;
}

// a Meta não deixa mudar o código: recria com o novo e apaga o antigo
export async function trocarCodigo(input: { connectionId: string; catalogId: string; productId: string; codigo: string }): Promise<{ ok: true; id: string; antigoFicou: boolean } | { ok: false; error: string }> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  const codigo = String(input.codigo ?? "").trim();
  if (!ID.safeParse(input.productId).success || !codigo || codigo.length > 100) return falha("Dados inválidos.");
  let p: ProdutoMeta;
  try {
    p = await readProduct(c.a, input.productId);
  } catch (e) {
    return falha(mensagemCatalogo(e));
  }
  if (p.retailer_id === codigo) return falha("O código novo é igual ao atual.");
  const campos = { ...paramsProduto({ ...formDeProduto(p), codigo }), description: p.description || p.name || codigo };
  const novo = await rodar("catalogo.produto.codigo", c.catalogId, { produto: input.productId, de: p.retailer_id, para: codigo }, () => createProduct(c.a, c.catalogId, campos));
  if (!novo.ok) return novo;
  return excluirProduto({ connectionId: input.connectionId, catalogId: c.catalogId, productId: input.productId })
    .then((r) => ({ ok: true as const, id: novo.v, antigoFicou: !r.ok }));
}

// ---- versões do produto em outros idiomas (lidas e gravadas na Meta) ----

// erro da Meta em português; aqui "invalid" é dado do idioma, não token
function erroIdioma(e: unknown): string {
  if (!(e instanceof MetaError) || e.raw === undefined || e.kind === "auth" || e.kind === "permission") return mensagemCatalogo(e);
  return e.kind === "invalid" ? "O Facebook recusou os dados do idioma. Confira o código do produto e os campos." : mensagemMeta(e);
}

export async function lerIdiomas(input: { connectionId: string; catalogId: string; productId: string }): Promise<Leitura<{ items: IdiomaProduto[] }>> {
  const c = await contexto(input, false);
  if (typeof c === "string") return falha(c);
  if (!ID.safeParse(input.productId).success) return falha("Produto inválido.");
  try {
    return { ok: true, items: await readProductLanguages(c.a, input.productId) };
  } catch (e) {
    return falha(erroIdioma(e));
  }
}

const Codigo = z.string().regex(/^[a-z]{2,3}_[A-Z]{2}$/);
const Idioma = z.object({
  codigo: Codigo, titulo: z.string().max(200), descricao: z.string().max(9999), link: z.union([z.literal(""), Url]), marca: z.string().max(100),
}).strict().refine((i) => [i.titulo, i.descricao, i.link, i.marca].some((v) => v.trim()));

// codigo = retailer_id do produto (a Meta casa o idioma pelo id do item)
export async function salvarIdiomas(input: { connectionId: string; catalogId: string; codigo: string; salvar: IdiomaProduto[]; remover: string[] }): Promise<Simples> {
  const c = await contexto(input, true);
  if (typeof c === "string") return falha(c);
  const p = z.object({ codigo: z.string().trim().min(1).max(100), salvar: z.array(Idioma).max(50), remover: z.array(Codigo).max(50) }).safeParse(input);
  if (!p.success) return falha("Confira os idiomas: cada um precisa de ao menos um campo, e o link começa com http:// ou https://.");
  const { codigo, salvar, remover } = p.data;
  if (!salvar.length && !remover.length) return falha("Nada mudou");
  const r = await rodar("catalogo.produto.idiomas", c.catalogId, { codigo, salvar: salvar.map((i) => i.codigo), remover },
    () => saveProductLanguages(c.a, c.catalogId, codigo, salvar, remover), erroIdioma);
  return r.ok ? { ok: true } : r;
}
