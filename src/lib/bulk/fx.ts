// daily exchange rate to the member's Default Currency: public rate (ECB, via Frankfurter), currency codes only, cached for 1 h.
// null = couldn't get every rate (the caller refuses to submit instead of sending a value in the wrong currency)
export async function dailyFxRates(from: string, to: string[], f: typeof fetch = fetch): Promise<Record<string, number> | null> {
  const targets = [...new Set(to)].filter((c) => c !== from);
  if (!targets.length) return {};
  if (![from, ...targets].every((c) => /^[A-Z]{3}$/.test(c))) return null;
  try {
    const r = await f(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${targets.join(",")}`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const rates = ((await r.json()) as { rates?: Record<string, unknown> }).rates ?? {};
    const out: Record<string, number> = {};
    for (const c of targets) {
      const v = rates[c];
      if (typeof v !== "number" || !(v > 0)) return null;
      out[c] = v;
    }
    return out;
  } catch {
    return null;
  }
}
