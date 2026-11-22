// Intervalo personalizado (YYYY-MM-DD): valida no servidor antes de ir para time_range da Graph API.
export function parseRange(de?: string, ate?: string, today = new Date()): { since: string; until: string } | null {
  const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
  if (!ok(de) || !ok(ate) || de! > ate!) return null;
  if (ate! > today.toISOString().slice(0, 10)) return null; // sem datas futuras
  return { since: de!, until: ate! };
}
