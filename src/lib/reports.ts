// Pure rules for the Reports screen (tests/relatorios.test.ts). Dates as yyyy-mm-dd in the São Paulo time zone.
import { z } from "zod";
import { spDay } from "@/lib/dashboard";
import { aggregate, type InsRow } from "@/lib/metrics";

export type ReportTypeId = "mensal" | "semanal" | "campanha" | "personalizado";
export type ReportStatusId = "processando" | "pronto" | "erro";

// classes spelled out in full so Tailwind finds them
export const REPORT_TYPES: Record<ReportTypeId, { label: string; title: string; badge: string }> = {
  mensal: { label: "Mensal", title: "Relatório Mensal", badge: "bg-[#38bdf8]/10 text-[#38bdf8] border-[#38bdf8]/20" },
  semanal: { label: "Semanal", title: "Relatório Semanal", badge: "bg-success/10 text-success border-success/20" },
  campanha: { label: "Campanha", title: "Relatório de Campanha", badge: "bg-purple-500/10 text-purple-600 border-purple-500/20" },
  personalizado: { label: "Personalizado", title: "Relatório Personalizado", badge: "bg-warning/10 text-warning border-warning/20" },
};
export const STATUS: Record<ReportStatusId, { label: string; badge: string }> = {
  processando: { label: "Processando", badge: "bg-warning/10 text-warning border-warning/20" },
  pronto: { label: "Pronto", badge: "bg-success/10 text-success border-success/20" },
  erro: { label: "Erro", badge: "bg-destructive/10 text-destructive border-destructive/20" },
};

export type MetricId = "gasto" | "impressoes" | "alcance" | "cliques" | "ctr" | "cpc" | "cpm" | "resultados" | "custo_resultado" | "campanhas" | "anuncios" | "falhas";
export const METRICS: { id: MetricId; label: string; format: "money" | "int" | "pct"; source: "meta" | "adsforge" }[] = [
  { id: "gasto", label: "Gasto", format: "money", source: "meta" },
  { id: "impressoes", label: "Impressões", format: "int", source: "meta" },
  { id: "alcance", label: "Alcance", format: "int", source: "meta" },
  { id: "cliques", label: "Cliques", format: "int", source: "meta" },
  { id: "ctr", label: "CTR", format: "pct", source: "meta" },
  { id: "cpc", label: "CPC", format: "money", source: "meta" },
  { id: "cpm", label: "CPM", format: "money", source: "meta" },
  { id: "resultados", label: "Resultados", format: "int", source: "meta" },
  { id: "custo_resultado", label: "Custo por resultado", format: "money", source: "meta" },
  { id: "campanhas", label: "Campanhas criadas", format: "int", source: "adsforge" },
  { id: "anuncios", label: "Anúncios criados", format: "int", source: "adsforge" },
  { id: "falhas", label: "Falhas", format: "int", source: "adsforge" },
];
const IDS = METRICS.map((m) => m.id) as [MetricId, ...MetricId[]];
export const MAX_REPORT_ACCOUNTS = 15;
export const MAX_REPORT_DAYS = 92;

// ---- dates ----
const atNoon = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(atNoon(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((atNoon(to).getTime() - atNoon(from).getTime()) / 86_400_000) + 1;

// monthly: day 1 of the month until today; weekly: Monday to Sunday of the last full week
export function periodRange(kind: "mensal" | "semanal", now: Date): { desde: string; ate: string } {
  const today = spDay(now);
  if (kind === "mensal") return { desde: `${today.slice(0, 8)}01`, ate: today };
  const monday = addDays(today, -((atNoon(today).getUTCDay() + 6) % 7));
  return { desde: addDays(monday, -7), ate: addDays(monday, -1) };
}

// ISO 8601 week: the week belongs to the year of its Thursday
export function isoWeek(iso: string): number {
  const thursday = addDays(iso, 3 - ((atNoon(iso).getUTCDay() + 6) % 7));
  return Math.floor((atNoon(thursday).getTime() - atNoon(`${thursday.slice(0, 4)}-01-01`).getTime()) / 86_400_000 / 7) + 1;
}

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const periodLabel = (from: string, to: string) => `${ddmm(from)} - ${ddmm(to)}`;

export function defaultName(kind: ReportTypeId, from: string, to: string): string {
  if (kind === "mensal") return `Relatório Mensal - ${MONTHS[+from.slice(5, 7) - 1]} ${from.slice(0, 4)}`;
  if (kind === "semanal") return `Relatório Semanal - Semana ${isoWeek(from)}`;
  return `${REPORT_TYPES[kind].title} - ${ddmm(from)} a ${ddmm(to)}`;
}

export const availableLabel = (n: number) => (n === 1 ? "1 relatório disponível" : `${n} relatórios disponíveis`);

// "processando" stuck for more than 10 min = generation died midway
export const effectiveStatus = (status: ReportStatusId, createdAt: string, now: Date): ReportStatusId =>
  status === "processando" && now.getTime() - new Date(createdAt).getTime() > 10 * 60_000 ? "erro" : status;

// ---- parameters ----
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// monthly/weekly: period and metrics come from the rule, not from the browser
export function paramsSchema(now: Date) {
  const today = spDay(now);
  return z.object({
    tipo: z.enum(["mensal", "semanal", "personalizado"], { error: "Tipo de relatório inválido." }),
    desde: z.string().regex(ISO_DATE, "Data inicial inválida.").optional(),
    ate: z.string().regex(ISO_DATE, "Data final inválida.").optional(),
    contas: z.array(z.uuid({ error: "Conta inválida." }), { error: "Escolha ao menos uma conta." }).min(1, "Escolha ao menos uma conta.").max(MAX_REPORT_ACCOUNTS, `Escolha até ${MAX_REPORT_ACCOUNTS} contas.`),
    metricas: z.array(z.enum(IDS, { error: "Métrica inválida." })).optional(),
    nome: z.string().trim().max(120, "Nome com mais de 120 caracteres.").optional(),
  }).transform((p) => {
    const per = p.tipo === "personalizado" ? { desde: p.desde ?? "", ate: p.ate ?? "" } : periodRange(p.tipo, now);
    const metrics = p.tipo === "personalizado" ? IDS.filter((m) => p.metricas?.includes(m)) : [...IDS];
    return { tipo: p.tipo as ReportTypeId, ...per, contas: [...new Set(p.contas)], metricas: metrics, nome: p.nome || defaultName(p.tipo, per.desde, per.ate) };
  }).superRefine((p, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (!ISO_DATE.test(p.desde) || !ISO_DATE.test(p.ate) || Number.isNaN(atNoon(p.desde).getTime()) || Number.isNaN(atNoon(p.ate).getTime())) return issue("Escolha as datas De e Até.");
    if (p.desde > p.ate) return issue("A data De precisa ser antes da data Até.");
    if (p.ate > today) return issue("A data Até não pode ser no futuro.");
    if (daysBetween(p.desde, p.ate) > MAX_REPORT_DAYS) return issue(`O período pode ter no máximo ${MAX_REPORT_DAYS} dias.`);
    if (!p.metricas.length) issue("Escolha ao menos uma métrica.");
  });
}
export type ReportParams = z.output<ReturnType<typeof paramsSchema>>;
export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos.";

// ---- data ----
export type Totals = { gasto: number; impressoes: number; alcance: number; cliques: number; resultados: number | null; campanhas: number; anuncios: number; falhas: number };
export type ReportAccount = Totals & { id: string; nome: string; moeda: string };
export type ReportData = { contas: ReportAccount[]; dias: { moeda: string; days: { day: string; spend: number }[] }[]; lotes: number; producao: Production; avisos: string[] };
export type Production = { campanhas: number; anuncios: number; falhas: number };

// the account's totals row (no time_increment) + AdsForge production; result by the same rule as aggregate()
export function accountFromInsights(c: { id: string; nome: string; moeda: string }, total: (InsRow & { reach?: string }) | undefined, prod: Production): ReportAccount {
  const b = aggregate([{ currency: c.moeda, rows: total ? [total] : [] }])[0];
  return { ...c, gasto: b.spend, impressoes: b.impressions, alcance: Number(total?.reach) || 0, cliques: b.clicks, resultados: b.results, ...prod };
}

// AdsForge published items (status done/failed) per account, and distinct jobs
export function countProduction(items: { job_id: string; ad_account_id: string; level: string; status: string }[]) {
  const byAccount = new Map<string, Production>();
  for (const i of items) {
    const p = byAccount.get(i.ad_account_id) ?? { campanhas: 0, anuncios: 0, falhas: 0 };
    if (i.level === "campaign" && i.status === "done") p.campanhas++;
    else if (i.level === "ad" && i.status === "done") p.anuncios++;
    else if (i.level === "ad" && i.status === "failed") p.falhas++;
    byAccount.set(i.ad_account_id, p);
  }
  const production = { campanhas: 0, anuncios: 0, falhas: 0 };
  for (const p of byAccount.values()) { production.campanhas += p.campanhas; production.anuncios += p.anuncios; production.falhas += p.falhas; }
  return { porConta: byAccount, producao: production, lotes: new Set(items.map((i) => i.job_id)).size };
}

// sums per currency (never mixes currencies); resultados = null only if no account had results
export function totalsByCurrency(accounts: ReportAccount[]): { currency: string; contas: number; totals: Totals }[] {
  const byCurrency = new Map<string, { accounts: number; totals: Totals }>();
  for (const c of accounts) {
    const b = byCurrency.get(c.moeda) ?? { accounts: 0, totals: { gasto: 0, impressoes: 0, alcance: 0, cliques: 0, resultados: null, campanhas: 0, anuncios: 0, falhas: 0 } };
    const t = b.totals;
    b.accounts++;
    t.gasto += c.gasto; t.impressoes += c.impressoes; t.alcance += c.alcance; t.cliques += c.cliques;
    t.campanhas += c.campanhas; t.anuncios += c.anuncios; t.falhas += c.falhas;
    if (c.resultados != null) t.resultados = (t.resultados ?? 0) + c.resultados;
    byCurrency.set(c.moeda, b);
  }
  return [...byCurrency].sort(([a], [b]) => a.localeCompare(b)).map(([currency, b]) => ({ currency, contas: b.accounts, totals: b.totals }));
}

export function metricValue(id: MetricId, t: Totals): number | null {
  switch (id) {
    case "gasto": return t.gasto;
    case "impressoes": return t.impressoes;
    case "alcance": return t.alcance;
    case "cliques": return t.cliques;
    case "ctr": return t.impressoes ? (t.cliques / t.impressoes) * 100 : null;
    case "cpc": return t.cliques ? t.gasto / t.cliques : null;
    case "cpm": return t.impressoes ? (t.gasto / t.impressoes) * 1000 : null;
    case "resultados": return t.resultados;
    case "custo_resultado": return t.resultados ? t.gasto / t.resultados : null;
    default: return t[id];
  }
}

const meta = (id: MetricId) => METRICS.find((m) => m.id === id)!;
export function formatMetric(id: MetricId, v: number | null, currency: string): string {
  if (v == null) return "—";
  const f = meta(id).format;
  if (f === "pct") return `${v.toFixed(2).replace(".", ",")}%`;
  if (f === "int") return new Intl.NumberFormat("pt-BR").format(v);
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(v); } catch { return `${v.toFixed(2)} ${currency}`; }
}

// spreadsheet: Conta;Moeda;<metrics>, one row per account and one "Total <currency>" per currency (number with comma, no symbol);
// at the end, the screen's "No AdsForge" block (Lotes + selected AdsForge metrics), which holds even if Meta fails
export function csvRows(data: Pick<ReportData, "contas" | "lotes" | "producao">, metricIds: MetricId[]): (string | number)[][] {
  const num = (id: MetricId, t: Totals) => {
    const v = metricValue(id, t);
    return v == null ? "" : meta(id).format === "int" ? v : v.toFixed(2).replace(".", ",");
  };
  const selected = METRICS.filter((m) => metricIds.includes(m.id));
  return [
    ["Conta", "Moeda", ...selected.map((m) => m.label)],
    ...data.contas.map((c) => [c.nome, c.moeda, ...selected.map((m) => num(m.id, c))]),
    ...totalsByCurrency(data.contas).map((g) => [`Total ${g.currency}`, g.currency, ...selected.map((m) => num(m.id, g.totals))]),
    [],
    ["No AdsForge"],
    ["Lotes", data.lotes],
    ...selected.filter((m) => m.source === "adsforge").map((m) => [m.label, data.producao[m.id as keyof Production]]),
  ];
}

// Content-Disposition: fallback ASCII name + real UTF-8 name (the header doesn't accept every character)
export function contentDisposition(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").replace(/\s+/g, " ").trim() || "relatorio";
  const ascii = clean.normalize("NFD").replace(/[^\x20-\x7e]/g, "").trim() || "relatorio";
  return `attachment; filename="${ascii}.csv"; filename*=UTF-8''${encodeURIComponent(`${clean}.csv`)}`;
}

// live preview (/relatorios/ver): parameters in the URL, validated again by paramsSchema
export const toQuery = (p: ReportParams) =>
  new URLSearchParams({ tipo: p.tipo, desde: p.desde, ate: p.ate, contas: p.contas.join(","), metricas: p.metricas.join(","), nome: p.nome }).toString();
export function fromQuery(sp: Record<string, string | string[] | undefined>) {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const list = (k: string) => (s(k) ?? "").split(",").filter(Boolean);
  return { tipo: s("tipo"), desde: s("desde"), ate: s("ate"), contas: list("contas"), metricas: list("metricas"), nome: s("nome") };
}
