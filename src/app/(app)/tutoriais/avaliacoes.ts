export type Nota = { media: number; total: number };

// "5,0" — uma casa, vírgula, como na referência
export const notaTexto = (m: number) => m.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const resumoNota = (media: number, total: number) =>
  total > 0 ? `${notaTexto(media)} · ${total} ${total === 1 ? "avaliação" : "avaliações"}` : "Seja o primeiro a avaliar";

// média e contagem por vídeo a partir das linhas de tutorial_ratings
export function agregarNotas(linhas: { slug: string; stars: number }[]): Record<string, Nota> {
  const soma: Record<string, { s: number; n: number }> = {};
  for (const { slug, stars } of linhas) {
    const a = (soma[slug] ??= { s: 0, n: 0 });
    a.s += stars;
    a.n += 1;
  }
  return Object.fromEntries(Object.entries(soma).map(([k, { s, n }]) => [k, { media: s / n, total: n }]));
}

// radiogroup: → e ↑ avançam, ← e ↓ voltam (presos em 1..5), Home = 1, End = 5; outra tecla não mexe
export function proximaEstrela(atual: number, tecla: string): number | null {
  if (tecla === "Home") return 1;
  if (tecla === "End") return 5;
  if (tecla === "ArrowRight" || tecla === "ArrowUp") return Math.min(5, Math.max(1, atual + 1));
  if (tecla === "ArrowLeft" || tecla === "ArrowDown") return Math.max(1, atual - 1);
  return null;
}
