export const MB = 1024 * 1024;
export const LIMITS = { image: 30 * MB, video: 4096 * MB };
// size in 1024-based MB with a dot, like the wizard's creative list (reference format): the same file shows the same number on every screen
export const formatSize = (n: number | null) => (n == null ? "—" : n >= 1024 * MB ? `${(n / MB / 1024).toFixed(2)} GB` : `${(n / MB).toFixed(2)} MB`);
// URL import goes through disk on the server: lower cap (shortcut: no direct streaming to Storage)
export const URL_VIDEO_LIMIT = 500 * MB;

const BY_EXT = {
  jpg: ["image", "image/jpeg"], jpeg: ["image", "image/jpeg"], png: ["image", "image/png"], webp: ["image", "image/webp"],
  mp4: ["video", "video/mp4"], mov: ["video", "video/quicktime"],
} as const;
const MIMES: Set<string> = new Set(Object.values(BY_EXT).map((v) => v[1]));

export type FileCheck = { ok: true; kind: "image" | "video"; mime: string } | { ok: false; error: string };

// type by extension; the given mime (if any) must be one of the accepted ones and of the same family
export function checkFile(name: string, mime: string, size: number, videoLimit = LIMITS.video): FileCheck {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const t = BY_EXT[ext as keyof typeof BY_EXT];
  if (!t || (mime && (!MIMES.has(mime) || !mime.startsWith(t[0] + "/")))) {
    return { ok: false, error: "Formato não aceito. Use JPG, PNG, WEBP (imagem) ou MP4, MOV (vídeo)." };
  }
  const [kind, canonical] = t;
  if (!(size > 0)) return { ok: false, error: "Arquivo vazio." };
  const limit = kind === "image" ? LIMITS.image : videoLimit;
  if (size > limit) return { ok: false, error: `Arquivo grande demais (máximo ${Math.round(limit / MB)} MB para ${kind === "image" ? "imagem" : "vídeo"}).` };
  return { ok: true, kind, mime: canonical };
}

// checks the stored object against the row (actual size within the limit, mime equal to the declared one)
export function verifyStored(kind: "image" | "video", expectedMime: string, size: number, mime: string): { ok: true } | { ok: false; error: string } {
  if (!(size > 0)) return { ok: false, error: "Arquivo vazio ou não encontrado no armazenamento." };
  if (size > LIMITS[kind]) return { ok: false, error: "O arquivo enviado excede o limite de tamanho." };
  if (!expectedMime || mime !== expectedMime) return { ok: false, error: "O tipo do arquivo enviado não confere." };
  return { ok: true };
}

export function safeFileName(name: string): string {
  const s = (name.split(/[\/]/).pop() ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^\.+/, "");
  return s || "arquivo";
}

// folders: up to 10 levels of nested folders (reference limit)
export const MAX_FOLDER_DEPTH = 10;
type FolderNode = { id: string; parent_id: string | null };
// folder level (root = 1; no folder = 0), walking up the parents; the cap of 50 avoids looping on a cycle
export function folderDepth(folders: FolderNode[], id: string | null): number {
  const parentOf = new Map(folders.map((f) => [f.id, f.parent_id]));
  let n = 0;
  for (let c = id; c && parentOf.has(c) && n < 50; c = parentOf.get(c) ?? null) n++;
  return n;
}
// how many levels the folder takes up with its subfolders (on its own = 1)
export function folderHeight(folders: FolderNode[], id: string, guard = 0): number {
  if (guard > 50) return guard;
  return 1 + Math.max(0, ...folders.filter((f) => f.parent_id === id).map((f) => folderHeight(folders, f.id, guard + 1)));
}
