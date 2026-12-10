export const MAX_COMMENT_LENGTH = 1000;
export const COMMENTS_PER_PAGE = 50;

export type TutorialComment = { id: string; author: string; text: string; createdAt: string; mine: boolean };

// text trimmed at both ends: fewer than 2 → "curto", more than 1,000 → "longo"
export function validateComment(text: string): "curto" | "longo" | null {
  const t = text.trim();
  if (t.length < 2) return "curto";
  if (t.length > MAX_COMMENT_LENGTH) return "longo";
  return null;
}

export const formatCount = (n: number) => n.toLocaleString("pt-BR");

const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

// under 7 days: relative ("há 5 minutos", "ontem"); after that, "1 de dez. de 2026"
export function commentDate(iso: string, now: Date): string {
  const d = new Date(iso);
  const s = Math.max(0, Math.round((now.getTime() - d.getTime()) / 1000));
  if (s < 60) return rtf.format(-s, "second");
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  if (s < 7 * 86400) return rtf.format(-Math.floor(s / 86400), "day");
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" });
}

// merges the next page without duplicates (the first page may have shifted after a new comment)
export function mergeComments(a: TutorialComment[], b: TutorialComment[]): TutorialComment[] {
  const seen = new Set(a.map((c) => c.id));
  return [...a, ...b.filter((c) => !seen.has(c.id))];
}

export type CommentRow = { id: string; user_id: string | null; author_name: string; body: string; created_at: string };
export const COMMENT_COLUMNS = "id,user_id,author_name,body,created_at";

export const toComment = (r: CommentRow, userId: string): TutorialComment =>
  ({ id: r.id, author: r.author_name || "Cliente", text: r.body, createdAt: r.created_at, mine: r.user_id === userId });
