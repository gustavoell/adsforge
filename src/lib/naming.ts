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
};

export const NAME_VARS = ["conta", "data", "n", "campanha_n", "conjunto_n", "anuncio_n", "criativo", "objetivo", "pais"] as const;
export const MAX_NAME_BYTES = 400;

const pad = (n: number) => String(n).padStart(2, "0");

export function renderName(template: string, vars: NameVars): { name: string; truncated: boolean } {
  const full = template.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (!(NAME_VARS as readonly string[]).includes(k)) return m;
    if (k === "data") return `${pad(vars.data.getDate())}/${pad(vars.data.getMonth() + 1)}`;
    return String(vars[k as keyof NameVars]);
  });
  if (Buffer.byteLength(full) <= MAX_NAME_BYTES) return { name: full, truncated: false };
  let name = "";
  let bytes = 0;
  for (const ch of full) { // itera por code point: nunca parte par substituto
    const b = Buffer.byteLength(ch);
    if (bytes + b > MAX_NAME_BYTES) break;
    name += ch;
    bytes += b;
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
