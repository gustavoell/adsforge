// posicionamentos da prévia (enum ad_format de /act_{id}/generatepreviews na v27.0)
export const FORMATOS_PREVIA = [
  { formato: "MOBILE_FEED_STANDARD", rotulo: "Feed (celular)" },
  { formato: "FACEBOOK_STORY_MOBILE", rotulo: "Stories" },
  { formato: "FACEBOOK_REELS_MOBILE", rotulo: "Reels" },
] as const;
export type FormatoPrevia = (typeof FORMATOS_PREVIA)[number]["formato"];

export type IframePrevia = { src: string; width: number | null; height: number | null };

export const previaParams = (creative: Record<string, unknown>, formato: FormatoPrevia) => ({ creative, ad_format: formato });

// o iframe da Meta só é renderizado pelo src: https, porta padrão, sem credenciais e num domínio da Meta
export function urlPreviaValida(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  return h === "facebook.com" || h.endsWith(".facebook.com") || h.endsWith(".fbcdn.net");
}

const entidades = (s: string) => s.replace(/&(amp|#38|#x26);/gi, "&").replace(/&(quot|#34|#x22);/gi, '"').replace(/&(#39|#x27|apos);/gi, "'");
const dimensao = (tag: string, attr: string) => {
  const n = Number(new RegExp(`\\s${attr}\\s*=\\s*["']?(\\d{2,4})`, "i").exec(tag)?.[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// `body` do AdPreview é HTML com um <iframe>: devolve só o src validado (nunca o HTML) e o tamanho sugerido
export function iframeDaPrevia(body: unknown): IframePrevia | null {
  if (typeof body !== "string") return null;
  const tag = /<iframe\b[^>]*>/i.exec(body)?.[0];
  if (!tag) return null;
  const m = /\ssrc\s*=\s*(["'])(.*?)\1/i.exec(tag);
  if (!m) return null;
  const src = entidades(m[2].trim());
  return urlPreviaValida(src) ? { src, width: dimensao(tag, "width"), height: dimensao(tag, "height") } : null;
}
