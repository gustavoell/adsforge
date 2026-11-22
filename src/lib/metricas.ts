// Agregação da tela Métricas (tests/metricas.test.ts). Nunca mistura moedas: um bloco por moeda.
export type InsRow = { date_start?: string; spend?: string; impressions?: string; clicks?: string; actions?: { action_type: string; value: string }[] };
export type ContaInsights = { currency: string; rows: InsRow[] };
export type Bloco = {
  currency: string; contas: number; spend: number; impressions: number; clicks: number;
  ctr: number | null; cpc: number | null; results: number | null; costPerResult: number | null; days: { day: string; spend: number }[];
};

// no nível da conta não há objetivo: "resultado" = primeiro evento destes que aparecer no total (compra, depois cadastro)
const RESULT_ACTIONS = ["omni_purchase", "purchase", "lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];

export function agregar(contas: ContaInsights[]): Bloco[] {
  const por = new Map<string, { n: number; spend: number; imp: number; clk: number; days: Map<string, number>; acts: Map<string, number> }>();
  for (const c of contas) {
    const b = por.get(c.currency) ?? { n: 0, spend: 0, imp: 0, clk: 0, days: new Map(), acts: new Map() };
    b.n++;
    for (const r of c.rows) {
      const s = Number(r.spend) || 0;
      b.spend += s;
      b.imp += Number(r.impressions) || 0;
      b.clk += Number(r.clicks) || 0;
      if (r.date_start) b.days.set(r.date_start, (b.days.get(r.date_start) ?? 0) + s);
      for (const a of r.actions ?? []) b.acts.set(a.action_type, (b.acts.get(a.action_type) ?? 0) + (Number(a.value) || 0));
    }
    por.set(c.currency, b);
  }
  return [...por].sort(([a], [b]) => a.localeCompare(b)).map(([currency, b]) => {
    const tipo = RESULT_ACTIONS.find((t) => b.acts.has(t));
    const results = tipo ? b.acts.get(tipo)! : null;
    return {
      currency, contas: b.n, spend: b.spend, impressions: b.imp, clicks: b.clk,
      ctr: b.imp ? (b.clk / b.imp) * 100 : null, cpc: b.clk ? b.spend / b.clk : null,
      results, costPerResult: results ? b.spend / results : null,
      days: [...b.days].sort(([a], [x]) => a.localeCompare(x)).map(([day, spend]) => ({ day, spend })),
    };
  });
}
