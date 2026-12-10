export type RatingStats = { average: number; total: number };

// "5,0" — one decimal place, comma, as in the reference
export const formatRating = (m: number) => m.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const ratingSummary = (average: number, total: number) =>
  total > 0 ? `${formatRating(average)} · ${total} ${total === 1 ? "avaliação" : "avaliações"}` : "Seja o primeiro a avaliar";

// average and count per video from the tutorial_ratings rows
export function aggregateRatings(rows: { slug: string; stars: number }[]): Record<string, RatingStats> {
  const sums: Record<string, { s: number; n: number }> = {};
  for (const { slug, stars } of rows) {
    const a = (sums[slug] ??= { s: 0, n: 0 });
    a.s += stars;
    a.n += 1;
  }
  return Object.fromEntries(Object.entries(sums).map(([k, { s, n }]) => [k, { average: s / n, total: n }]));
}

// radiogroup: → and ↑ go forward, ← and ↓ go back (clamped to 1..5), Home = 1, End = 5; any other key does nothing
export function nextStar(current: number, key: string): number | null {
  if (key === "Home") return 1;
  if (key === "End") return 5;
  if (key === "ArrowRight" || key === "ArrowUp") return Math.min(5, Math.max(1, current + 1));
  if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(1, current - 1);
  return null;
}
