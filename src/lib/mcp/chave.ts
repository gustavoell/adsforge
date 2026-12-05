import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

// Chave de acesso do AdsForge para assistentes de IA: "afk_" + 32 bytes aleatórios em base64url.
// O banco guarda só o sha256 (hex) e o prefixo para a lista; a chave em claro aparece uma vez, a quem a criou.
const FORMATO = /^afk_[A-Za-z0-9_-]{43}$/;

export const hashChave = (chave: string): string => createHash("sha256").update(chave, "utf8").digest("hex");
export const prefixoChave = (chave: string): string => chave.slice(0, 8);

export function gerarChave(): { chave: string; hash: string; prefixo: string } {
  const chave = `afk_${randomBytes(32).toString("base64url")}`;
  return { chave, hash: hashChave(chave), prefixo: prefixoChave(chave) };
}

// "Authorization: Bearer afk_..." -> a chave, ou null se faltar ou não tiver o formato (nem consulta o banco)
export function lerBearer(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return m && FORMATO.test(m[1]) ? m[1] : null;
}

// nome que o usuário dá à chave (o banco também confere 1 a 60 caracteres)
export const nomeChave = z.string().trim().min(1, "Dê um nome à chave.").max(60, "Use até 60 caracteres.");
