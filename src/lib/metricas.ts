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

export type PontoDia = { dia: string; investimento: number; impressoes: number; cliques: number; resultados: number };
export type SerieDiaria = { resultado: "Compras" | "Cadastros" | null; pontos: PontoDia[] };

const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Gráfico do modal da conta. A Meta omite dias sem entrega: viram 0 para a linha não ligar pontos distantes.
// Intervalo: os `dias` que terminam ontem (como os presets last_Nd), estendido se a Meta devolver dia fora dele.
export function serieDiaria(rows: InsRow[], dias: number, hoje: string): SerieDiaria {
  const tipo = RESULT_ACTIONS.find((t) => rows.some((r) => r.actions?.some((a) => a.action_type === t))) ?? null;
  const por = new Map<string, PontoDia>();
  const ponto = (dia: string) => por.get(dia) ?? por.set(dia, { dia, investimento: 0, impressoes: 0, cliques: 0, resultados: 0 }).get(dia)!;
  for (const r of rows) {
    if (!r.date_start) continue;
    const p = ponto(r.date_start);
    p.investimento += Number(r.spend) || 0;
    p.impressoes += Number(r.impressions) || 0;
    p.cliques += Number(r.clicks) || 0;
    for (const a of r.actions ?? []) if (a.action_type === tipo) p.resultados += Number(a.value) || 0;
  }
  const vistos = [...por.keys()].sort();
  const inicio = vistos[0] && vistos[0] < somaDias(hoje, -dias) ? vistos[0] : somaDias(hoje, -dias);
  const fim = vistos.length && vistos[vistos.length - 1] > somaDias(hoje, -1) ? vistos[vistos.length - 1] : somaDias(hoje, -1);
  for (let d = inicio; d <= fim; d = somaDias(d, 1)) ponto(d);
  return {
    resultado: !tipo ? null : tipo.includes("purchase") ? "Compras" : "Cadastros",
    pontos: [...por.values()].sort((a, b) => a.dia.localeCompare(b.dia)),
  };
}
