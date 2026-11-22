import "server-only";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import dns from "node:dns";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage } from "node:http";
import { isPublicAddress } from "./ssrf";
import { LIMITS, URL_VIDEO_LIMIT } from "./media-rules";

export class ImportError extends Error {}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov",
};
const DRIVE_HTML = "O Drive não liberou o download direto. Deixe o arquivo como 'Qualquer pessoa com o link' ou baixe e envie pelo upload.";

// resolve e valida o DNS na mesma chamada que conecta (sem janela para DNS rebinding)
const lookup: LookupFunction = (host, opts, cb) => {
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err, "", 0);
    if (!addrs.length || addrs.some((a) => !isPublicAddress(a.address))) return cb(new Error("blocked"), "", 0);
    if (opts.all) (cb as unknown as (e: null, a: typeof addrs) => void)(null, addrs);
    else cb(null, addrs[0].address, addrs[0].family);
  });
};

function get(url: URL): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup, timeout: 30_000, headers: { "user-agent": "AdsForge/1.0", accept: "*/*" } }, resolve);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

// https apenas, porta 443, sem IP interno, redirecionamentos manuais (máx. 3) revalidados a cada salto
async function safeGet(start: string): Promise<{ res: IncomingMessage; url: URL }> {
  let url: URL;
  try { url = new URL(start); } catch { throw new ImportError("Link inválido."); }
  for (let hop = 0; ; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || (url.port && url.port !== "443") || url.username || url.password) {
      throw new ImportError("Só são aceitos links https:// públicos.");
    }
    if (isIP(host) && !isPublicAddress(host)) throw new ImportError("Endereço não permitido.");
    let res: IncomingMessage;
    try { res = await get(url); } catch (e) {
      throw new ImportError(e instanceof Error && e.message === "blocked" ? "Endereço não permitido." : "Não foi possível baixar o link.");
    }
    const loc = res.headers.location;
    if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && loc) {
      res.destroy();
      if (hop >= 3) throw new ImportError("Redirecionamentos demais.");
      try { url = new URL(loc, url); } catch { throw new ImportError("Link inválido."); }
      continue;
    }
    if (res.statusCode !== 200) { res.destroy(); throw new ImportError(`O link respondeu com erro ${res.statusCode}.`); }
    return { res, url };
  }
}

export type Downloaded = { file: string; dir: string; size: number; mime: string; name: string };

// baixa para disco (nunca em memória), abortando ao passar do limite; o chamador apaga `dir`
export async function downloadToTemp(link: string): Promise<Downloaded> {
  const { res, url } = await safeGet(link);
  const mime = (res.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (mime === "text/html" && /(^|\.)google\.com$/.test(url.hostname)) { res.destroy(); throw new ImportError(DRIVE_HTML); }
  const ext = EXT[mime];
  if (!ext) { res.destroy(); throw new ImportError("O link não é uma imagem (JPG, PNG, WEBP) nem um vídeo (MP4, MOV)."); }
  const limit = mime.startsWith("image/") ? LIMITS.image : URL_VIDEO_LIMIT;
  const tooBig = new ImportError(`Arquivo grande demais para importar por link (máximo ${Math.round(limit / 1048576)} MB). Baixe e envie pelo upload.`);
  if (Number(res.headers["content-length"]) > limit) { res.destroy(); throw tooBig; }

  const raw = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(String(res.headers["content-disposition"] ?? ""))?.[1] ?? url.pathname.split("/").pop() ?? "";
  let decoded = raw; try { decoded = decodeURIComponent(raw); } catch { /* mantém */ }
  const base = decoded.replace(/\.[^.]*$/, "") || "importado";
  const dir = await mkdtemp(path.join(tmpdir(), "adsforge-"));
  const file = path.join(dir, "dl");
  let size = 0;
  try {
    await pipeline(res, new Transform({
      transform(chunk: Buffer, _e, cb) { size += chunk.length; cb(size > limit ? tooBig : null, chunk); },
    }), createWriteStream(file));
  } catch (e) {
    await rm(dir, { recursive: true, force: true });
    throw e instanceof ImportError ? e : new ImportError("Falha ao baixar o link.");
  }
  return { file, dir, size, mime, name: `${base}.${ext}` };
}
