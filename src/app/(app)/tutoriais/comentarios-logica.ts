export const MAX_COMENTARIO = 1000;
export const POR_PAGINA = 50;

export type Comentario = { id: string; autor: string; texto: string; criado: string; meu: boolean };

// texto sem espaços nas pontas: menos de 2 → "curto", mais de 1.000 → "longo"
export function validarComentario(texto: string): "curto" | "longo" | null {
  const t = texto.trim();
  if (t.length < 2) return "curto";
  if (t.length > MAX_COMENTARIO) return "longo";
  return null;
}

export const contador = (n: number) => n.toLocaleString("pt-BR");

const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

// menos de 7 dias: relativa ("há 5 minutos", "ontem"); depois, "1 de dez. de 2026"
export function dataComentario(iso: string, agora: Date): string {
  const d = new Date(iso);
  const s = Math.max(0, Math.round((agora.getTime() - d.getTime()) / 1000));
  if (s < 60) return rtf.format(-s, "second");
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  if (s < 7 * 86400) return rtf.format(-Math.floor(s / 86400), "day");
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" });
}

// junta a página seguinte sem repetir (a primeira página pode ter andado depois de um comentário novo)
export function juntarComentarios(a: Comentario[], b: Comentario[]): Comentario[] {
  const vistos = new Set(a.map((c) => c.id));
  return [...a, ...b.filter((c) => !vistos.has(c.id))];
}

export type LinhaComentario = { id: string; user_id: string | null; author_name: string; body: string; created_at: string };
export const COLUNAS_COMENTARIO = "id,user_id,author_name,body,created_at";

export const paraComentario = (r: LinhaComentario, userId: string): Comentario =>
  ({ id: r.id, autor: r.author_name || "Cliente", texto: r.body, criado: r.created_at, meu: r.user_id === userId });
