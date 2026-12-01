export const MB = 1024 * 1024;
export const LIMITS = { image: 30 * MB, video: 4096 * MB };
// tamanho em MB de 1024 com ponto, como a lista de criativos do assistente (formato da referência): o mesmo arquivo mostra o mesmo número em toda tela
export const tamanho = (n: number | null) => (n == null ? "—" : n >= 1024 * MB ? `${(n / MB / 1024).toFixed(2)} GB` : `${(n / MB).toFixed(2)} MB`);
// importação por URL passa por disco no servidor: teto menor (shortcut: sem streaming direto ao Storage)
export const URL_VIDEO_LIMIT = 500 * MB;

const BY_EXT = {
  jpg: ["image", "image/jpeg"], jpeg: ["image", "image/jpeg"], png: ["image", "image/png"], webp: ["image", "image/webp"],
  mp4: ["video", "video/mp4"], mov: ["video", "video/quicktime"],
} as const;
const MIMES: Set<string> = new Set(Object.values(BY_EXT).map((v) => v[1]));

export type FileCheck = { ok: true; kind: "image" | "video"; mime: string } | { ok: false; error: string };

// tipo pela extensão; o mime informado (se houver) precisa ser um dos aceitos e da mesma família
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

// confere o objeto já armazenado contra a linha (tamanho real dentro do limite, mime igual ao declarado)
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

// pastas: até 10 níveis de pasta dentro de pasta (limite da referência)
export const MAX_NIVEIS_PASTA = 10;
type No = { id: string; parent_id: string | null };
// nível da pasta (raiz = 1; sem pasta = 0), subindo pelos pais; o teto de 50 evita laço se houver ciclo
export function nivelPasta(pastas: No[], id: string | null): number {
  const pai = new Map(pastas.map((f) => [f.id, f.parent_id]));
  let n = 0;
  for (let c = id; c && pai.has(c) && n < 50; c = pai.get(c) ?? null) n++;
  return n;
}
// quantos níveis a pasta ocupa com as subpastas (ela sozinha = 1)
export function alturaPasta(pastas: No[], id: string, guarda = 0): number {
  if (guarda > 50) return guarda;
  return 1 + Math.max(0, ...pastas.filter((f) => f.parent_id === id).map((f) => alturaPasta(pastas, f.id, guarda + 1)));
}
