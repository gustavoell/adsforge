// Pure rules of the catalog detail (no network): product status and availability, price, list states, texts and form.
import type { ProductLanguage } from "@/lib/meta/catalogs";

export type ProductStatus = "approved" | "rejected" | "pending" | "outdated" | "no_review";
export type Variant = "success" | "destructive" | "muted" | "warning";
export const PRODUCT_STATUSES: ProductStatus[] = ["approved", "rejected", "pending", "outdated", "no_review"];
// the reference's filter (plural) and badge (singular)
export const PRODUCT_STATUS_INFO: Record<ProductStatus, { filter: string; label: string; variant: Variant; tip?: string }> = {
  approved: { filter: "Aprovados", label: "Aprovado", variant: "success" },
  rejected: { filter: "Rejeitados", label: "Rejeitado", variant: "destructive" },
  pending: { filter: "Em análise", label: "Em análise", variant: "muted", tip: "A Meta está revisando este produto." },
  outdated: { filter: "Desatualizados", label: "Desatualizado", variant: "warning", tip: "O produto mudou depois da última revisão da Meta." },
  no_review: { filter: "Sem revisão", label: "Sem revisão", variant: "muted", tip: "A Meta ainda não revisou este produto." },
};

// empty or unknown review_status = no review
export const productStatus = (rs: string | null | undefined): ProductStatus =>
  (PRODUCT_STATUSES as string[]).includes(rs ?? "") ? (rs as ProductStatus) : "no_review";

export const AVAILABILITY_OPTIONS: [string, string][] = [["in stock", "Em estoque"], ["out of stock", "Sem estoque"], ["available for order", "Sob encomenda"], ["preorder", "Pré-venda"], ["discontinued", "Descontinuado"]];
// accepts "in stock" and "in_stock"; null = unknown
export const availabilityLabel = (av: string | null | undefined): string | null =>
  AVAILABILITY_OPTIONS.find(([v]) => v === (av ?? "").toLowerCase().replace(/_/g, " "))?.[1] ?? null;

export const CONDITION_OPTIONS: [string, string][] = [["", "Não informada"], ["new", "Novo"], ["refurbished", "Recondicionado"], ["used", "Usado"]];

// Meta's formatted price ("R$12,90", "$1,234.56", "12.90 BRL") → number; null = no readable price
export function parsePrice(s: string | null | undefined): number | null {
  const t = (s ?? "").replace(/[^\d.,]/g, "");
  if (!/\d/.test(t)) return null;
  const i = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  // separator followed by 1-2 digits at the end = decimal; the rest are thousands
  const decimal = i >= 0 && t.length - i - 1 <= 2;
  const n = Number(decimal ? `${t.slice(0, i).replace(/[.,]/g, "")}.${t.slice(i + 1)}` : t.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

// current = what the customer pays; full = struck through when the sale price is lower
export function priceText(price?: string | null, sale?: string | null): { current: string; full: string | null } | null {
  if (!price) return null;
  const p = parsePrice(price), s = parsePrice(sale);
  return sale && p !== null && s !== null && s < p ? { current: sale, full: price } : { current: price, full: null };
}

export type ListState = "lista" | "erro" | "carregando" | "continuar" | "semAchado" | "vazio";
// the reference's decision order
export function productsState(s: { loaded: number; failed: boolean; loading: boolean; hasNext: boolean; filterActive: boolean }): ListState {
  if (s.loaded) return "lista";
  if (s.failed) return "erro";
  if (s.loading) return "carregando";
  if (s.hasNext && s.filterActive) return "continuar";
  return s.filterActive ? "semAchado" : "vazio";
}

export function noMatchMessage({ q, status: status, readCount: readCount }: { q: string; status: ProductStatus | ""; readCount?: number }): string {
  const statusText = status ? `situação ${PRODUCT_STATUS_INFO[status].label}` : "";
  const base = q.trim() && statusText ? `Nenhum produto com esse nome ou código e ${statusText}` : q.trim() ? "Nenhum produto com esse nome ou código" : `Nenhum produto com ${statusText}`;
  return readCount ? `${base} nos ${readCount} carregados.` : `${base}.`;
}

export const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;
export const productCount = (n: number, total: number | null) =>
  total !== null ? `Mostrando ${n} de ${Math.max(total, n)} produtos` : `${plural(n, "produto carregado", "produtos carregados")}`;
export const emptyCount = (n: number, one: string, many: string) => `${plural(n, one, many)} neste catálogo`;

export const feedType = (schedule: { interval?: string } | null | undefined) => (schedule ? "Programada" : "Envio manual");
const INTERVALS: Record<string, string> = { HOURLY: "A cada hora", DAILY: "Diária", WEEKLY: "Semanal", MONTHLY: "Mensal" };
export const feedInterval = (i: string | null | undefined) => INTERVALS[(i ?? "").toUpperCase()] ?? null;

// "BM X" without repeating when the name already starts with BM
export const bmLabel = (name: string) => (/^bm\b/i.test(name.trim()) ? name : `BM ${name}`);

const REASONS: [RegExp, string][] = [[/polic/i, "Violação de política"], [/image/i, "Imagem ausente ou inválida"], [/mislead|claim/i, "Alegações enganosas"]];
export const rejectionReason = (t: string) => REASONS.find(([r]) => r.test(t))?.[1] ?? "Motivo informado pelo Facebook";

// "12,90" / "12.90" / "1.234,56" → cents; null = invalid
export function toCents(s: string): number | null {
  const t = s.trim().replace(/\s|R\$/g, "");
  if (!/^\d{1,3}([.,]?\d{3})*([.,]\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return null;
  const n = parsePrice(t);
  return n === null ? null : Math.round(n * 100);
}
const formatReais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export type ProductFormValues = {
  name: string; link: string; description: string; price: string; currency: string; brand: string; promo: string; retailerId: string;
  mediaType: "imagem" | "video"; image: string; video: string; availability: string; condition: string; extras: string[];
};
export const EMPTY_PRODUCT_FORM: ProductFormValues = { name: "", link: "", description: "", price: "", currency: "BRL", brand: "", promo: "", retailerId: "", mediaType: "imagem", image: "", video: "", availability: "in stock", condition: "", extras: [] };

const httpOk = (u: string) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(u.trim());

// isNew = create (requires the mandatory fields); edit = empty does not clear, only validates what was filled in
export function validateProduct(f: ProductFormValues, isNew = true): string | null {
  if (isNew) {
    const missing = [!f.name.trim() && "nome", !f.link.trim() && "link da página", !f.price.trim() && "preço", !f.image.trim() && "imagem"].filter(Boolean);
    if (missing.length) return `Falta: ${missing.join(", ")}`;
  }
  if (f.price.trim() && toCents(f.price) === null) return "Preço inválido";
  if (f.promo.trim() && toCents(f.promo) === null) return "Preço promocional inválido";
  const links = [f.link, f.image, f.mediaType === "video" ? f.video : "", ...f.extras].filter((u) => u.trim());
  if (links.some((u) => !httpOk(u))) return "Use links que começam com http:// ou https://";
  return null;
}

// Meta parameters (price in cents); base = current values when editing: only what changed and is not empty is sent
export function productParams(f: ProductFormValues, base?: ProductFormValues): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const changed = (k: keyof ProductFormValues) => {
    const v = f[k];
    return typeof v === "string" ? !!v.trim() && (!base || v.trim() !== (base[k] as string).trim()) : false;
  };
  if (changed("name")) p.name = f.name.trim();
  if (changed("link")) p.url = f.link.trim();
  if (changed("description")) p.description = f.description.trim();
  if (changed("brand")) p.brand = f.brand.trim();
  if (changed("image")) p.image_url = f.image.trim();
  if (f.mediaType === "video" && changed("video")) p.video = [{ url: f.video.trim() }];
  if (changed("availability")) p.availability = f.availability;
  if (changed("condition")) p.condition = f.condition;
  if (f.price.trim() && (changed("price") || changed("currency"))) { p.price = toCents(f.price); p.currency = f.currency; }
  if (changed("promo")) { p.sale_price = toCents(f.promo); p.currency = f.currency; }
  const extras = f.extras.map((u) => u.trim()).filter(Boolean);
  if (extras.length && (!base || extras.join() !== base.extras.join())) p.additional_image_urls = extras;
  if (!base) { p.retailer_id = f.retailerId.trim() || `af_${Date.now().toString(36)}`; p.availability ??= f.availability; }
  return p;
}

// product read from Meta → form (the price comes formatted; becomes "12,90")
export function productToForm(p: { name?: string; url?: string; description?: string; price?: string; sale_price?: string; currency?: string; brand?: string; retailer_id?: string; image_url?: string; availability?: string; condition?: string; additional_image_urls?: string[] }): ProductFormValues {
  const pr = parsePrice(p.price), sp = parsePrice(p.sale_price);
  return {
    ...EMPTY_PRODUCT_FORM, name: p.name ?? "", link: p.url ?? "", description: p.description ?? "", price: pr === null ? "" : formatReais(Math.round(pr * 100)),
    currency: p.currency ?? "BRL", brand: p.brand ?? "", promo: sp === null ? "" : formatReais(Math.round(sp * 100)), retailerId: p.retailer_id ?? "",
    image: p.image_url ?? "", availability: (p.availability ?? "in stock").replace(/_/g, " "), condition: p.condition ?? "", extras: p.additional_image_urls ?? [],
  };
}

// product set filter by retailer IDs; products without one are left out
export function productSetFilter(products: { retailer_id?: string }[]): { filter: { retailer_id: { is_any: string[] } }; missingRetailerId: number } {
  const ids = [...new Set(products.map((p) => p.retailer_id?.trim()).filter(Boolean) as string[])];
  return { filter: { retailer_id: { is_any: ids } }, missingRetailerId: products.filter((p) => !p.retailer_id?.trim()).length };
}

// languages of Meta's Localized Catalog (format from the docs: en_XX, fr_XX, es_XX; regional ones like pt_BR)
// shortcut: fixed list of the most used; a code read from Meta outside it shows as the code itself
export const PRODUCT_LANGUAGES: [string, string][] = [
  ["en_XX", "Inglês"], ["es_XX", "Espanhol"], ["fr_XX", "Francês"], ["de_XX", "Alemão"], ["it_XX", "Italiano"], ["pt_XX", "Português"],
  ["pt_BR", "Português (Brasil)"], ["pt_PT", "Português (Portugal)"], ["en_US", "Inglês (EUA)"], ["en_GB", "Inglês (Reino Unido)"], ["es_ES", "Espanhol (Espanha)"],
  ["es_LA", "Espanhol (América Latina)"], ["fr_CA", "Francês (Canadá)"], ["nl_XX", "Holandês"], ["pl_XX", "Polonês"], ["ro_XX", "Romeno"], ["ru_XX", "Russo"],
  ["tr_XX", "Turco"], ["ar_XX", "Árabe"], ["ja_XX", "Japonês"], ["ko_XX", "Coreano"], ["zh_CN", "Chinês (simplificado)"], ["zh_TW", "Chinês (tradicional)"],
];
export const languageName = (code: string) => PRODUCT_LANGUAGES.find(([c]) => c === code)?.[1] ?? code;
export const emptyLanguage = (code: string): ProductLanguage => ({ code, title: "", description: "", link: "", brand: "" });

const sameLanguage = (a: ProductLanguage, b: ProductLanguage) => (["title", "description", "link", "brand"] as const).every((k) => a[k].trim() === b[k].trim());
// what changed relative to what was read from Meta: new or changed go in salvar; removed ones in remover
export function languageChanges(current: ProductLanguage[], base: ProductLanguage[]): { salvar: ProductLanguage[]; remover: string[] } {
  return {
    salvar: current.filter((i) => { const b = base.find((x) => x.code === i.code); return !b || !sameLanguage(i, b); }),
    remover: base.filter((b) => !current.some((i) => i.code === b.code)).map((b) => b.code),
  };
}

// null = ok
export function validateLanguages(list: ProductLanguage[]): string | null {
  const empty = list.find((i) => ![i.title, i.description, i.link, i.brand].some((v) => v.trim()));
  if (empty) return `Preencha ao menos um campo em ${languageName(empty.code)}`;
  if (list.some((i) => i.link.trim() && !httpOk(i.link))) return "Use links que começam com http:// ou https://";
  return null;
}
