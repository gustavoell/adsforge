// Google Drive share link -> direct download link; any other format -> null
export function driveDownloadUrl(shareUrl: string): string | null {
  let u: URL;
  try { u = new URL(shareUrl.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.hostname !== "drive.google.com") return null;
  const id = u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1] ?? (u.pathname === "/open" ? u.searchParams.get("id") : null);
  return id && /^[\w-]+$/.test(id) ? `https://drive.google.com/uc?export=download&id=${id}` : null;
}
