// Aggregation for the Metrics screen (tests/metricas.test.ts). Never mixes currencies: one block per currency.
export type InsRow = { date_start?: string; spend?: string; impressions?: string; clicks?: string; actions?: { action_type: string; value: string }[] };
export type AccountInsights = { currency: string; rows: InsRow[] };
export type CurrencyBlock = {
  currency: string; accountCount: number; spend: number; impressions: number; clicks: number;
  ctr: number | null; cpc: number | null; results: number | null; costPerResult: number | null; days: { day: string; spend: number }[];
};

// there's no objective at account level: "result" = the first of these events that shows up in the total (purchase, then lead)
const RESULT_ACTIONS = ["omni_purchase", "purchase", "lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];

export function aggregate(accounts: AccountInsights[]): CurrencyBlock[] {
  const byCurrency = new Map<string, { n: number; spend: number; imp: number; clk: number; days: Map<string, number>; acts: Map<string, number> }>();
  for (const c of accounts) {
    const b = byCurrency.get(c.currency) ?? { n: 0, spend: 0, imp: 0, clk: 0, days: new Map(), acts: new Map() };
    b.n++;
    for (const r of c.rows) {
      const s = Number(r.spend) || 0;
      b.spend += s;
      b.imp += Number(r.impressions) || 0;
      b.clk += Number(r.clicks) || 0;
      if (r.date_start) b.days.set(r.date_start, (b.days.get(r.date_start) ?? 0) + s);
      for (const a of r.actions ?? []) b.acts.set(a.action_type, (b.acts.get(a.action_type) ?? 0) + (Number(a.value) || 0));
    }
    byCurrency.set(c.currency, b);
  }
  return [...byCurrency].sort(([a], [b]) => a.localeCompare(b)).map(([currency, b]) => {
    const resultType = RESULT_ACTIONS.find((t) => b.acts.has(t));
    const results = resultType ? b.acts.get(resultType)! : null;
    return {
      currency, accountCount: b.n, spend: b.spend, impressions: b.imp, clicks: b.clk,
      ctr: b.imp ? (b.clk / b.imp) * 100 : null, cpc: b.clk ? b.spend / b.clk : null,
      results, costPerResult: results ? b.spend / results : null,
      days: [...b.days].sort(([a], [x]) => a.localeCompare(x)).map(([day, spend]) => ({ day, spend })),
    };
  });
}

export type DayPoint = { dia: string; investimento: number; impressoes: number; cliques: number; resultados: number };
export type DailySeries = { result: "Compras" | "Cadastros" | null; points: DayPoint[] };

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Chart in the account modal. Meta omits days without delivery: they become 0 so the line doesn't join distant points.
// Range: the `days` ending yesterday (like the last_Nd presets), extended if Meta returns a day outside it.
export function dailySeries(rows: InsRow[], days: number, today: string): DailySeries {
  const resultType = RESULT_ACTIONS.find((t) => rows.some((r) => r.actions?.some((a) => a.action_type === t))) ?? null;
  const byDay = new Map<string, DayPoint>();
  const pointAt = (day: string) => byDay.get(day) ?? byDay.set(day, { dia: day, investimento: 0, impressoes: 0, cliques: 0, resultados: 0 }).get(day)!;
  for (const r of rows) {
    if (!r.date_start) continue;
    const p = pointAt(r.date_start);
    p.investimento += Number(r.spend) || 0;
    p.impressoes += Number(r.impressions) || 0;
    p.cliques += Number(r.clicks) || 0;
    for (const a of r.actions ?? []) if (a.action_type === resultType) p.resultados += Number(a.value) || 0;
  }
  const seen = [...byDay.keys()].sort();
  const start = seen[0] && seen[0] < addDays(today, -days) ? seen[0] : addDays(today, -days);
  const end = seen.length && seen[seen.length - 1] > addDays(today, -1) ? seen[seen.length - 1] : addDays(today, -1);
  for (let d = start; d <= end; d = addDays(d, 1)) pointAt(d);
  return {
    result: !resultType ? null : resultType.includes("purchase") ? "Compras" : "Cadastros",
    points: [...byDay.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
  };
}
