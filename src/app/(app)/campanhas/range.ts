// Custom range (YYYY-MM-DD): validated on the server before going into the Graph API time_range.
export function parseRange(from?: string, to?: string, today = new Date()): { since: string; until: string } | null {
  const ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
  if (!ok(from) || !ok(to) || from! > to!) return null;
  if (to! > today.toISOString().slice(0, 10)) return null; // no future dates
  return { since: from!, until: to! };
}
