// Regras puras da tela de Catálogo (sem rede): contador, "Atualizado há", filtros e ordem por coluna.
import type { Catalogo } from "@/lib/meta/catalog-rules";

export type Coluna = "nome" | "bm" | "produtos" | "pixels";
export type Cond = { op: string; v: string; v2: string };
export type FiltroColuna = { valores?: string[]; cond?: Cond };
export type Ordem = { col: Coluna; dir: "asc" | "desc" } | null;

export const OPS_TEXTO = ["Nenhuma", "Contém", "Não contém", "É igual a", "Não é igual a", "Começa com", "Termina com", "Está vazio", "Não está vazio"];
export const OPS_NUM = ["Nenhuma", "É igual a", "Não é igual a", "Maior que", "Maior ou igual a", "Menor que", "Menor ou igual a", "Entre"];
// condições que não pedem valor
const SEM_VALOR = ["Nenhuma", "Está vazio", "Não está vazio"];
export const pedeValor = (op: string) => !SEM_VALOR.includes(op);

const plural = (n: number) => (n === 1 ? "catálogo" : "catálogos");
// "1 catálogo", "Nenhum catálogo", com filtro "Nenhum de 1 catálogo" / "2 de 5 catálogos" (textos da referência)
export function contador(visiveis: number, total: number): string {
  if (visiveis === total) return total ? `${total} ${plural(total)}` : "Nenhum catálogo";
  return `${visiveis || "Nenhum"} de ${total} ${plural(total)}`;
}

// distância no formato do date-fns pt-BR que a referência usa ("há menos de um minuto", "há cerca de 1 hora", "há 3 dias")
export function ha(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "há menos de um minuto";
  if (m < 45) return m === 1 ? "há 1 minuto" : `há ${m} minutos`;
  if (m < 90) return "há cerca de 1 hora";
  const h = Math.round(m / 60);
  if (h < 24) return `há cerca de ${h} horas`;
  const d = Math.round(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

export function valorColuna(c: Catalogo, col: Coluna): string {
  if (col === "nome") return c.name;
  if (col === "bm") return c.bmName;
  if (col === "produtos") return c.products === null ? "" : String(c.products);
  return (c.pixels ?? []).map((p) => p.name).join(", ");
}

function passa(v: string, { op, v: a, v2: b }: Cond, numerica: boolean): boolean {
  if (op === "Nenhuma") return true;
  if (op === "Está vazio") return !v.trim();
  if (op === "Não está vazio") return !!v.trim();
  if (!a.trim()) return true; // condição sem valor digitado não filtra
  if (numerica) {
    if (!v) return false;
    const n = Number(v), x = Number(a), y = Number(b);
    if (op === "É igual a") return n === x;
    if (op === "Não é igual a") return n !== x;
    if (op === "Maior que") return n > x;
    if (op === "Maior ou igual a") return n >= x;
    if (op === "Menor que") return n < x;
    if (op === "Menor ou igual a") return n <= x;
    const fim = b.trim() ? y : x; // "Entre" sem o segundo valor vira "igual a"
    if (op === "Entre") return n >= Math.min(x, fim) && n <= Math.max(x, fim);
    return true;
  }
  const t = v.toLowerCase(), q = a.trim().toLowerCase();
  if (op === "Contém") return t.includes(q);
  if (op === "Não contém") return !t.includes(q);
  if (op === "É igual a") return t === q;
  if (op === "Não é igual a") return t !== q;
  if (op === "Começa com") return t.startsWith(q);
  if (op === "Termina com") return t.endsWith(q);
  return true;
}

export const filtroAtivo = (f?: FiltroColuna) => !!(f?.valores || (f?.cond && f.cond.op !== "Nenhuma"));

// filtros das colunas (valores marcados ou condição) e depois a ordem escolhida no popover
export function aplicarColunas(rows: Catalogo[], filtros: Partial<Record<Coluna, FiltroColuna>>, ordem: Ordem): Catalogo[] {
  const ativos = (Object.entries(filtros) as [Coluna, FiltroColuna][]).filter(([, f]) => filtroAtivo(f));
  const out = rows.filter((c) => ativos.every(([col, f]) => {
    const v = valorColuna(c, col);
    return (!f.valores || f.valores.includes(v)) && (!f.cond || passa(v, f.cond, col === "produtos"));
  }));
  if (!ordem) return out;
  const s = ordem.dir === "asc" ? 1 : -1;
  return [...out].sort((x, y) => {
    if (ordem.col === "produtos") return s * ((x.products ?? -1) - (y.products ?? -1));
    return s * valorColuna(x, ordem.col).localeCompare(valorColuna(y, ordem.col), "pt-BR");
  });
}
