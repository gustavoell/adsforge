// preview placements (ad_format enum of /act_{id}/generatepreviews in v27.0)
export const PREVIEW_FORMATS = [
  { format: "MOBILE_FEED_STANDARD", label: "Feed (celular)" },
  { format: "FACEBOOK_STORY_MOBILE", label: "Stories" },
  { format: "FACEBOOK_REELS_MOBILE", label: "Reels" },
] as const;
export type PreviewFormat = (typeof PREVIEW_FORMATS)[number]["format"];

export type PreviewIframe = { src: string; width: number | null; height: number | null };

export const previewParams = (creative: Record<string, unknown>, format: PreviewFormat) => ({ creative, ad_format: format });

// Meta's iframe is only rendered by its src: https, default port, no credentials and on a Meta domain
export function isValidPreviewUrl(raw: string): boolean {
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

const decodeEntities = (s: string) => s.replace(/&(amp|#38|#x26);/gi, "&").replace(/&(quot|#34|#x22);/gi, '"').replace(/&(#39|#x27|apos);/gi, "'");
const dimension = (tag: string, attr: string) => {
  const n = Number(new RegExp(`\\s${attr}\\s*=\\s*["']?(\\d{2,4})`, "i").exec(tag)?.[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// AdPreview's `body` is HTML with an <iframe>: returns only the validated src (never the HTML) and the suggested size
export function previewIframe(body: unknown): PreviewIframe | null {
  if (typeof body !== "string") return null;
  const tag = /<iframe\b[^>]*>/i.exec(body)?.[0];
  if (!tag) return null;
  const m = /\ssrc\s*=\s*(["'])(.*?)\1/i.exec(tag);
  if (!m) return null;
  const src = decodeEntities(m[2].trim());
  return isValidPreviewUrl(src) ? { src, width: dimension(tag, "width"), height: dimension(tag, "height") } : null;
}
