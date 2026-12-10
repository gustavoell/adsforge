import { fromMinorUnits } from "@/lib/meta/money";

// day (yyyy-mm-dd) of an instant in the account's time zone; invalid or missing time zone falls back to UTC
function dayInTimeZone(t: Date, timeZone: string | null) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone ?? "UTC" }).format(t);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(t);
  }
}

// today's/yesterday's spend is only valid if read today in the account's time zone; otherwise the screen shows "—"
export function spendOfDay(value: number | null, readAt: string | null, timeZone: string | null, now: Date): number | null {
  if (value == null || !readAt || Number.isNaN(Date.parse(readAt))) return null;
  return dayInTimeZone(new Date(readAt), timeZone) === dayInTimeZone(now, timeZone) ? value : null;
}

// value in minor units in the account's currency, without decimals (like the reference: "US$ 232", "R$ 0")
export function wholeCurrency(minor: number | null, currency: string | null): string {
  if (minor == null) return "—";
  const cur = currency ?? "BRL";
  const v = fromMinorUnits(minor, cur);
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v);
  } catch {
    return `${Math.round(v)} ${cur}`;
  }
}

// large numbers like the reference: 4.3K, 1.2M (dot, one decimal); below a thousand, integer
export function compactNumber(n: number): string {
  const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (Math.abs(n) >= 1e6) return `${one(n / 1e6)}M`;
  if (Math.abs(n) >= 1000) return `${one(n / 1000)}K`;
  return String(Math.round(n));
}
