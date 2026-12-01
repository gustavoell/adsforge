import { fromMinorUnits } from "@/lib/meta/money";

// dia (aaaa-mm-dd) de um instante no fuso da conta; fuso inválido ou ausente cai em UTC
function diaNoFuso(t: Date, fuso: string | null) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: fuso ?? "UTC" }).format(t);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(t);
  }
}

// gasto de hoje/ontem só vale se foi lido hoje no fuso da conta; senão a tela mostra "—"
export function gastoDoDia(valor: number | null, lidoEm: string | null, fuso: string | null, agora: Date): number | null {
  if (valor == null || !lidoEm || Number.isNaN(Date.parse(lidoEm))) return null;
  return diaNoFuso(new Date(lidoEm), fuso) === diaNoFuso(agora, fuso) ? valor : null;
}

// valor em unidades menores na moeda da conta, sem casas decimais (como a referência: "US$ 232", "R$ 0")
export function moedaInteira(minor: number | null, currency: string | null): string {
  if (minor == null) return "—";
  const cur = currency ?? "BRL";
  const v = fromMinorUnits(minor, cur);
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v);
  } catch {
    return `${Math.round(v)} ${cur}`;
  }
}

// números grandes como a referência: 4.3K, 1.2M (ponto, uma casa); abaixo de mil, inteiro
export function compacto(n: number): string {
  const um = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (Math.abs(n) >= 1e6) return `${um(n / 1e6)}M`;
  if (Math.abs(n) >= 1000) return `${um(n / 1000)}K`;
  return String(Math.round(n));
}
