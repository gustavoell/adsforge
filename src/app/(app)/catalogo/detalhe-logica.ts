// Regras puras do detalhe do catálogo (sem rede): situação e estoque do produto, preço, estados da lista, textos e formulário.
import type { IdiomaProduto } from "@/lib/meta/catalogs";

export type SituacaoProduto = "approved" | "rejected" | "pending" | "outdated" | "no_review";
export type Variante = "success" | "destructive" | "muted" | "warning";
export const SITUACOES: SituacaoProduto[] = ["approved", "rejected", "pending", "outdated", "no_review"];
// filtro (plural) e selo (singular) da referência
export const SITUACAO_PRODUTO: Record<SituacaoProduto, { filtro: string; rotulo: string; variante: Variante; dica?: string }> = {
  approved: { filtro: "Aprovados", rotulo: "Aprovado", variante: "success" },
  rejected: { filtro: "Rejeitados", rotulo: "Rejeitado", variante: "destructive" },
  pending: { filtro: "Em análise", rotulo: "Em análise", variante: "muted", dica: "A Meta está revisando este produto." },
  outdated: { filtro: "Desatualizados", rotulo: "Desatualizado", variante: "warning", dica: "O produto mudou depois da última revisão da Meta." },
  no_review: { filtro: "Sem revisão", rotulo: "Sem revisão", variante: "muted", dica: "A Meta ainda não revisou este produto." },
};

// review_status vazio ou desconhecido = sem revisão
export const situacaoProduto = (rs: string | null | undefined): SituacaoProduto =>
  (SITUACOES as string[]).includes(rs ?? "") ? (rs as SituacaoProduto) : "no_review";

export const ESTOQUES: [string, string][] = [["in stock", "Em estoque"], ["out of stock", "Sem estoque"], ["available for order", "Sob encomenda"], ["preorder", "Pré-venda"], ["discontinued", "Descontinuado"]];
// aceita "in stock" e "in_stock"; null = desconhecido
export const estoque = (av: string | null | undefined): string | null =>
  ESTOQUES.find(([v]) => v === (av ?? "").toLowerCase().replace(/_/g, " "))?.[1] ?? null;

export const CONDICOES: [string, string][] = [["", "Não informada"], ["new", "Novo"], ["refurbished", "Recondicionado"], ["used", "Usado"]];

// preço formatado da Meta ("R$12,90", "$1,234.56", "12.90 BRL") → número; null = sem preço legível
export function numeroPreco(s: string | null | undefined): number | null {
  const t = (s ?? "").replace(/[^\d.,]/g, "");
  if (!/\d/.test(t)) return null;
  const i = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  // separador seguido de 1-2 dígitos no fim = decimal; o resto é milhar
  const decimal = i >= 0 && t.length - i - 1 <= 2;
  const n = Number(decimal ? `${t.slice(0, i).replace(/[.,]/g, "")}.${t.slice(i + 1)}` : t.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

// atual = o que o cliente paga; cheio = riscado quando a promoção é menor
export function precoTexto(price?: string | null, sale?: string | null): { atual: string; cheio: string | null } | null {
  if (!price) return null;
  const p = numeroPreco(price), s = numeroPreco(sale);
  return sale && p !== null && s !== null && s < p ? { atual: sale, cheio: price } : { atual: price, cheio: null };
}

export type EstadoLista = "lista" | "erro" | "carregando" | "continuar" | "semAchado" | "vazio";
// ordem de decisão da referência
export function estadoProdutos(s: { carregados: number; falhou: boolean; carregando: boolean; temProxima: boolean; filtroAtivo: boolean }): EstadoLista {
  if (s.carregados) return "lista";
  if (s.falhou) return "erro";
  if (s.carregando) return "carregando";
  if (s.temProxima && s.filtroAtivo) return "continuar";
  return s.filtroAtivo ? "semAchado" : "vazio";
}

export function mensagemSemAchado({ q, situacao, lidos }: { q: string; situacao: SituacaoProduto | ""; lidos?: number }): string {
  const sit = situacao ? `situação ${SITUACAO_PRODUTO[situacao].rotulo}` : "";
  const base = q.trim() && sit ? `Nenhum produto com esse nome ou código e ${sit}` : q.trim() ? "Nenhum produto com esse nome ou código" : `Nenhum produto com ${sit}`;
  return lidos ? `${base} nos ${lidos} carregados.` : `${base}.`;
}

export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
export const contagemProdutos = (n: number, total: number | null) =>
  total !== null ? `Mostrando ${n} de ${Math.max(total, n)} produtos` : `${plural(n, "produto carregado", "produtos carregados")}`;
export const vazioDe = (n: number, um: string, varios: string) => `${plural(n, um, varios)} neste catálogo`;

export const tipoFonte = (schedule: { interval?: string } | null | undefined) => (schedule ? "Programada" : "Envio manual");
const INTERVALOS: Record<string, string> = { HOURLY: "A cada hora", DAILY: "Diária", WEEKLY: "Semanal", MONTHLY: "Mensal" };
export const intervaloFonte = (i: string | null | undefined) => INTERVALOS[(i ?? "").toUpperCase()] ?? null;

// "BM X" sem repetir quando o nome já começa com BM
export const rotuloBm = (nome: string) => (/^bm\b/i.test(nome.trim()) ? nome : `BM ${nome}`);

const MOTIVOS: [RegExp, string][] = [[/polic/i, "Violação de política"], [/image/i, "Imagem ausente ou inválida"], [/mislead|claim/i, "Alegações enganosas"]];
export const motivoRejeicao = (t: string) => MOTIVOS.find(([r]) => r.test(t))?.[1] ?? "Motivo informado pelo Facebook";

// "12,90" / "12.90" / "1.234,56" → centavos; null = inválido
export function centavos(s: string): number | null {
  const t = s.trim().replace(/\s|R\$/g, "");
  if (!/^\d{1,3}([.,]?\d{3})*([.,]\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(t)) return null;
  const n = numeroPreco(t);
  return n === null ? null : Math.round(n * 100);
}
const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export type FormProduto = {
  nome: string; link: string; descricao: string; preco: string; moeda: string; marca: string; promo: string; codigo: string;
  midia: "imagem" | "video"; imagem: string; video: string; estoque: string; condicao: string; extras: string[];
};
export const FORM_VAZIO: FormProduto = { nome: "", link: "", descricao: "", preco: "", moeda: "BRL", marca: "", promo: "", codigo: "", midia: "imagem", imagem: "", video: "", estoque: "in stock", condicao: "", extras: [] };

const httpOk = (u: string) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(u.trim());

// novo = criar (exige os obrigatórios); editar = vazio não apaga, só valida o que foi preenchido
export function validarProduto(f: FormProduto, novo = true): string | null {
  if (novo) {
    const falta = [!f.nome.trim() && "nome", !f.link.trim() && "link da página", !f.preco.trim() && "preço", !f.imagem.trim() && "imagem"].filter(Boolean);
    if (falta.length) return `Falta: ${falta.join(", ")}`;
  }
  if (f.preco.trim() && centavos(f.preco) === null) return "Preço inválido";
  if (f.promo.trim() && centavos(f.promo) === null) return "Preço promocional inválido";
  const links = [f.link, f.imagem, f.midia === "video" ? f.video : "", ...f.extras].filter((u) => u.trim());
  if (links.some((u) => !httpOk(u))) return "Use links que começam com http:// ou https://";
  return null;
}

// parâmetros da Meta (preço em centavos); base = valores atuais na edição: só vai o que mudou e não está vazio
export function paramsProduto(f: FormProduto, base?: FormProduto): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const muda = (k: keyof FormProduto) => {
    const v = f[k];
    return typeof v === "string" ? !!v.trim() && (!base || v.trim() !== (base[k] as string).trim()) : false;
  };
  if (muda("nome")) p.name = f.nome.trim();
  if (muda("link")) p.url = f.link.trim();
  if (muda("descricao")) p.description = f.descricao.trim();
  if (muda("marca")) p.brand = f.marca.trim();
  if (muda("imagem")) p.image_url = f.imagem.trim();
  if (f.midia === "video" && muda("video")) p.video = [{ url: f.video.trim() }];
  if (muda("estoque")) p.availability = f.estoque;
  if (muda("condicao")) p.condition = f.condicao;
  if (f.preco.trim() && (muda("preco") || muda("moeda"))) { p.price = centavos(f.preco); p.currency = f.moeda; }
  if (muda("promo")) { p.sale_price = centavos(f.promo); p.currency = f.moeda; }
  const extras = f.extras.map((u) => u.trim()).filter(Boolean);
  if (extras.length && (!base || extras.join() !== base.extras.join())) p.additional_image_urls = extras;
  if (!base) { p.retailer_id = f.codigo.trim() || `af_${Date.now().toString(36)}`; p.availability ??= f.estoque; }
  return p;
}

// produto lido da Meta → formulário (o preço vem formatado; vira "12,90")
export function formDeProduto(p: { name?: string; url?: string; description?: string; price?: string; sale_price?: string; currency?: string; brand?: string; retailer_id?: string; image_url?: string; availability?: string; condition?: string; additional_image_urls?: string[] }): FormProduto {
  const pr = numeroPreco(p.price), sp = numeroPreco(p.sale_price);
  return {
    ...FORM_VAZIO, nome: p.name ?? "", link: p.url ?? "", descricao: p.description ?? "", preco: pr === null ? "" : reais(Math.round(pr * 100)),
    moeda: p.currency ?? "BRL", marca: p.brand ?? "", promo: sp === null ? "" : reais(Math.round(sp * 100)), codigo: p.retailer_id ?? "",
    imagem: p.image_url ?? "", estoque: (p.availability ?? "in stock").replace(/_/g, " "), condicao: p.condition ?? "", extras: p.additional_image_urls ?? [],
  };
}

// filtro do conjunto pelos códigos; produtos sem código não entram
export function filtroConjunto(produtos: { retailer_id?: string }[]): { filter: { retailer_id: { is_any: string[] } }; semCodigo: number } {
  const ids = [...new Set(produtos.map((p) => p.retailer_id?.trim()).filter(Boolean) as string[])];
  return { filter: { retailer_id: { is_any: ids } }, semCodigo: produtos.filter((p) => !p.retailer_id?.trim()).length };
}

// idiomas do Localized Catalog da Meta (formato da doc: en_XX, fr_XX, es_XX; regionais como pt_BR)
// shortcut: lista fixa dos mais usados; um código lido da Meta fora dela aparece pelo próprio código
export const IDIOMAS: [string, string][] = [
  ["en_XX", "Inglês"], ["es_XX", "Espanhol"], ["fr_XX", "Francês"], ["de_XX", "Alemão"], ["it_XX", "Italiano"], ["pt_XX", "Português"],
  ["pt_BR", "Português (Brasil)"], ["pt_PT", "Português (Portugal)"], ["en_US", "Inglês (EUA)"], ["en_GB", "Inglês (Reino Unido)"], ["es_ES", "Espanhol (Espanha)"],
  ["es_LA", "Espanhol (América Latina)"], ["fr_CA", "Francês (Canadá)"], ["nl_XX", "Holandês"], ["pl_XX", "Polonês"], ["ro_XX", "Romeno"], ["ru_XX", "Russo"],
  ["tr_XX", "Turco"], ["ar_XX", "Árabe"], ["ja_XX", "Japonês"], ["ko_XX", "Coreano"], ["zh_CN", "Chinês (simplificado)"], ["zh_TW", "Chinês (tradicional)"],
];
export const nomeIdioma = (codigo: string) => IDIOMAS.find(([c]) => c === codigo)?.[1] ?? codigo;
export const idiomaVazio = (codigo: string): IdiomaProduto => ({ codigo, titulo: "", descricao: "", link: "", marca: "" });

const igualIdioma = (a: IdiomaProduto, b: IdiomaProduto) => (["titulo", "descricao", "link", "marca"] as const).every((k) => a[k].trim() === b[k].trim());
// o que mudou em relação ao lido da Meta: novos ou alterados vão em salvar; os que sumiram, em remover
export function mudancasIdiomas(atual: IdiomaProduto[], base: IdiomaProduto[]): { salvar: IdiomaProduto[]; remover: string[] } {
  return {
    salvar: atual.filter((i) => { const b = base.find((x) => x.codigo === i.codigo); return !b || !igualIdioma(i, b); }),
    remover: base.filter((b) => !atual.some((i) => i.codigo === b.codigo)).map((b) => b.codigo),
  };
}

// null = ok
export function validarIdiomas(lista: IdiomaProduto[]): string | null {
  const vazio = lista.find((i) => ![i.titulo, i.descricao, i.link, i.marca].some((v) => v.trim()));
  if (vazio) return `Preencha ao menos um campo em ${nomeIdioma(vazio.codigo)}`;
  if (lista.some((i) => i.link.trim() && !httpOk(i.link))) return "Use links que começam com http:// ou https://";
  return null;
}
