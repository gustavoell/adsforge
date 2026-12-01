// câmbio do dia para a Moeda Padrão do membro: taxa pública (BCE, via Frankfurter), só com códigos de moeda, guardada por 1 h.
// null = não deu para obter todas as taxas (quem chama recusa o envio em vez de mandar valor na moeda errada)
export async function cambioDoDia(from: string, to: string[], f: typeof fetch = fetch): Promise<Record<string, number> | null> {
  const alvo = [...new Set(to)].filter((c) => c !== from);
  if (!alvo.length) return {};
  if (![from, ...alvo].every((c) => /^[A-Z]{3}$/.test(c))) return null;
  try {
    const r = await f(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${alvo.join(",")}`, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const rates = ((await r.json()) as { rates?: Record<string, unknown> }).rates ?? {};
    const out: Record<string, number> = {};
    for (const c of alvo) {
      const v = rates[c];
      if (typeof v !== "number" || !(v > 0)) return null;
      out[c] = v;
    }
    return out;
  } catch {
    return null;
  }
}
