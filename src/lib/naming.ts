export type NameVars = {
  conta: string;
  data: Date;
  n: number;
  campanha_n: number;
  conjunto_n: number;
  anuncio_n: number;
  criativo: string;
  objetivo: string;
  pais: string;
  timeZone?: string; // fuso da conta; padrão America/Sao_Paulo
};

export const NAME_VARS = ["conta", "data", "n", "campanha_n", "conjunto_n", "anuncio_n", "criativo", "objetivo", "pais"] as const;
export const MAX_NAME_BYTES = 400;

const enc = new TextEncoder(); // client-safe (sem Buffer)
const bytes = (s: string) => enc.encode(s).length;

export function renderName(template: string, vars: NameVars): { name: string; truncated: boolean } {
  const full = template.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (!(NAME_VARS as readonly string[]).includes(k)) return m;
    if (k === "data") return new Intl.DateTimeFormat("pt-BR", { timeZone: vars.timeZone ?? "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(vars.data);
    return String(vars[k as Exclude<keyof NameVars, "timeZone">]);
  });
  if (bytes(full) <= MAX_NAME_BYTES) return { name: full, truncated: false };
  let name = "";
  let used = 0;
  // por grafema: não parte emoji ZWJ, bandeira, tom de pele nem acento combinado
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(full)) {
    const b = bytes(segment);
    if (used + b > MAX_NAME_BYTES) break;
    name += segment;
    used += b;
  }
  return { name, truncated: true };
}

export function unknownVars(template: string): string[] {
  const out = new Set<string>();
  for (const m of template.matchAll(/\{(\w+)\}/g)) if (!(NAME_VARS as readonly string[]).includes(m[1])) out.add(m[1]);
  return [...out];
}

const ZERO_DECIMAL = new Set(["JPY", "KRW", "CLP", "COP", "ISK", "TWD", "HUF", "VND", "IDR", "PYG"]);

// valores da Meta vêm em unidades menores da moeda (centavos)
export function formatMinor(amount: number | null, currency: string | null): string {
  if (amount == null) return "—";
  const cur = currency ?? "BRL";
  const v = amount / (ZERO_DECIMAL.has(cur) ? 1 : 100);
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v);
  } catch {
    return `${v} ${cur}`;
  }
}
