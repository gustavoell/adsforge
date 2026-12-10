// currencies without decimal places at Meta (the value is already the minor unit)
export const ZERO_DECIMAL = new Set(["JPY", "KRW", "CLP", "COP", "ISK", "TWD", "HUF", "VND", "IDR", "PYG", "CRC"]);

const factor = (currency: string) => (ZERO_DECIMAL.has(currency) ? 1 : 100);

export const toMinorUnits = (amount: number, currency: string): number => Math.round(amount * factor(currency));
export const fromMinorUnits = (minor: number, currency: string): number => minor / factor(currency);
