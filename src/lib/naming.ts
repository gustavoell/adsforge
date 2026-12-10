import { fromMinorUnits } from "@/lib/meta/money";

export type NameVars = {
  conta: string;
  data: Date; // scheduled date (schedule.start or now)
  n: number;
  campanha_n: number;
  conjunto_n: number;
  anuncio_n: number;
  criativo: string;
  criativos?: string; // creative names in brackets ([N1][N2]); on the campaign, the 1st one's name
  objetivo: string;
  pais: string;
  timeZone?: string; // account time zone; default America/Sao_Paulo
  // new ones (optional: missing ones become "")
  apelido?: string;
  conta_id?: string;
  orcamento?: string;
  estrutura?: string;
  seq_global?: number;
  pixel?: string;
  lote?: string;
  paises?: string;
  pagina?: string; // name of the account's page
  agora?: Date; // current date for {hoje:...}; default = data
  seqStart?: string; // start of {n}; the width comes from the text ("01" -> 2 digits)
  custom?: Record<string, string>; // {x:nome}
};

export const NAME_VARS = [
  "conta", "apelido", "conta_id", "data", "n", "campanha_n", "conjunto_n", "anuncio_n", "criativo", "criativos", "objetivo", "pais", "paises",
  "orcamento", "estrutura", "seq_global", "pixel", "lote", "pagina", "ano", "ano2", "mes", "dia",
] as const;
export const DATE_FORMATS_BR = ["DD_MM_AA", "DD-MM-AA", "DD.MM.AA", "DD/MM/AA", "DDMMAA", "DD_MM_AAAA", "DD.MM", "DD/MM", "DD_MM", "DD-MM"] as const;
export const DATE_FORMATS_US = ["MM_DD_AA", "MM-DD-AA", "MM.DD.AA", "MM/DD/AA", "MMDDAA", "MM_DD_AAAA", "MM_DD", "MM-DD", "MM.DD", "MM/DD"] as const;
const DATE_FORMATS: readonly string[] = [...DATE_FORMATS_BR, ...DATE_FORMATS_US];
export const MAX_NAME_BYTES = 400;
export const CUSTOM_NAME_RE = /^[a-z0-9_]{1,20}$/;

// {name}, {name:arg}; arg without braces
const TOKEN = /\{(\w+)(?::([^{}]*))?\}/g;

// h23: midnight comes out as "00" (with hour12:false some engines give "24")
export function dateParts(d: Date, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { AAAA: p.year, AA: p.year.slice(-2), MM: p.month, DD: p.day, HH: p.hour, mm: p.minute };
}
// {hoje:AAAA} … {hoje:mm}: a single part of the current date/time (the reference's DATA (ATUAL) group)
const TODAY_PARTS: readonly string[] = ["AAAA", "AA", "MM", "DD", "HH", "mm"];
const fmtDate = (d: Date, tz: string, f: string) => { const p = dateParts(d, tz); return f.replace(/AAAA|AA|DD|MM/g, (k) => p[k as keyof typeof p]); };

function resolve(k: string, arg: string | undefined, v: NameVars): string | null {
  const tz = v.timeZone ?? "America/Sao_Paulo";
  if (k === "data" || k === "hoje") {
    const d = k === "hoje" ? (v.agora ?? v.data) : v.data;
    if (arg === undefined) return k === "data" ? fmtDate(d, tz, "DD/MM") : null;
    if (k === "hoje" && TODAY_PARTS.includes(arg)) return dateParts(d, tz)[arg as keyof ReturnType<typeof dateParts>];
    return DATE_FORMATS.includes(arg) ? fmtDate(d, tz, arg) : null;
  }
  if (k === "x") return arg !== undefined && v.custom && Object.hasOwn(v.custom, arg) ? v.custom[arg] : null;
  if (arg !== undefined) return null;
  if (k === "ano" || k === "ano2" || k === "mes" || k === "dia") return dateParts(v.data, tz)[({ ano: "AAAA", ano2: "AA", mes: "MM", dia: "DD" } as const)[k]];
  if (k === "n") {
    const start = parseInt(v.seqStart ?? "1", 10);
    return String((Number.isFinite(start) ? start : 1) + v.n - 1).padStart((v.seqStart ?? "1").length, "0");
  }
  if (!(NAME_VARS as readonly string[]).includes(k)) return null;
  return String((v as Record<string, unknown>)[k] ?? "");
}

const enc = new TextEncoder(); // client-safe (no Buffer)
const bytes = (s: string) => enc.encode(s).length;

export function renderName(template: string, vars: NameVars): { name: string; truncated: boolean } {
  const full = template.replace(TOKEN, (m, k: string, arg?: string) => resolve(k, arg, vars) ?? m);
  if (bytes(full) <= MAX_NAME_BYTES) return { name: full, truncated: false };
  let name = "";
  let used = 0;
  // per grapheme: doesn't split ZWJ emoji, flags, skin tones or combining accents
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(full)) {
    const b = bytes(segment);
    if (used + b > MAX_NAME_BYTES) break;
    name += segment;
    used += b;
  }
  return { name, truncated: true };
}

// customNames: if given, {x:nome} with a name outside the list also counts as unknown
export function unknownVars(template: string, customNames?: string[]): string[] {
  const out = new Set<string>();
  const probe = { custom: Object.fromEntries((customNames ?? []).map((n) => [n, ""])) } as NameVars;
  for (const m of template.matchAll(TOKEN)) {
    const [raw, k, arg] = m;
    const ok = k === "x" && !customNames ? arg !== undefined : resolve(k, arg, { ...probe, data: new Date(0), n: 1 }) !== null;
    if (!ok) out.add(raw.slice(1, -1));
  }
  return [...out];
}

// Meta values come in currency minor units (cents)
export function formatMinor(amount: number | null, currency: string | null): string {
  if (amount == null) return "—";
  const cur = currency ?? "BRL";
  const v = fromMinorUnits(amount, cur);
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(v);
  } catch {
    return `${v} ${cur}`;
  }
}

// the "{{" list in the Template: position inside the Popup's inner box (p) from the cursor (r); below if it fits, otherwise on the side with more room, with the height limited to what's left (6px from the cursor + 6px from the edge)
export function varListPosition(p: { x: number; y: number; w: number; h: number }, r: { left: number; top: number; bottom: number }) {
  const below = p.y + p.h - r.bottom, above = r.top - p.y, fitsBelow = below >= 326 || below >= above;
  return { left: Math.min(r.left - p.x, p.w - 270), alt: Math.min(320, (fitsBelow ? below : above) - 12), ...(fitsBelow ? { top: r.bottom - p.y + 6 } : { bottom: p.y + p.h - r.top + 6 }) };
}
