import { spDay } from "@/lib/dashboard";

// Billing usage history: ads created per month over the 12 months up to the current one (São Paulo time zone), oldest to current
export const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export type MonthCount = { year: number; month: number; n: number };

// created_per_day rows (day yyyy-mm-dd, level, count); only ads count
export function monthlyHistory(rows: { day: string; level: string; n: number | string }[], now: Date = new Date()): MonthCount[] {
  const [year, month] = spDay(now).split("-").map(Number);
  const months = Array.from({ length: 12 }, (_, k) => {
    const t = year * 12 + month - 1 - (11 - k);
    return { year: Math.floor(t / 12), month: (t % 12) + 1, n: 0 };
  });
  for (const r of rows) {
    if (r.level !== "ad") continue;
    const [a, m] = r.day.split("-").map(Number);
    const target = months.find((x) => x.year === a && x.month === m);
    if (target) target.n += Number(r.n);
  }
  return months;
}

// bar width as in the reference: proportional to the largest month, with a 2% minimum when there was any ad
export const barWidth = (n: number, max: number): number => Math.max((n / Math.max(max, 1)) * 100, n > 0 ? 2 : 0);
