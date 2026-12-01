import { diaSP } from "@/lib/dashboard";

// Histórico de Uso do Financeiro: anúncios criados por mês nos 12 meses até o atual (fuso de São Paulo), do mais antigo ao atual
export const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export type Mes = { ano: number; mes: number; n: number };

// linhas de created_per_day (dia yyyy-mm-dd, nível, quantidade); só os anúncios contam
export function historicoMensal(rows: { day: string; level: string; n: number | string }[], now: Date = new Date()): Mes[] {
  const [ano, mes] = diaSP(now).split("-").map(Number);
  const meses = Array.from({ length: 12 }, (_, k) => {
    const t = ano * 12 + mes - 1 - (11 - k);
    return { ano: Math.floor(t / 12), mes: (t % 12) + 1, n: 0 };
  });
  for (const r of rows) {
    if (r.level !== "ad") continue;
    const [a, m] = r.day.split("-").map(Number);
    const alvo = meses.find((x) => x.ano === a && x.mes === m);
    if (alvo) alvo.n += Number(r.n);
  }
  return meses;
}

// largura da barra como na referência: proporcional ao maior mês, com 2% mínimos quando houve algum anúncio
export const larguraBarra = (n: number, max: number): number => Math.max((n / Math.max(max, 1)) * 100, n > 0 ? 2 : 0);
