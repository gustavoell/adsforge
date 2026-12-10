import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

// AdsForge access key for AI assistants: "afk_" + 32 random bytes in base64url.
// The database stores only the sha256 (hex) and the prefix for the list; the plaintext key is shown once, to whoever created it.
const KEY_FORMAT = /^afk_[A-Za-z0-9_-]{43}$/;

export const hashKey = (key: string): string => createHash("sha256").update(key, "utf8").digest("hex");
export const keyPrefix = (key: string): string => key.slice(0, 8);

export function generateKey(): { key: string; hash: string; prefix: string } {
  const key = `afk_${randomBytes(32).toString("base64url")}`;
  return { key, hash: hashKey(key), prefix: keyPrefix(key) };
}

// "Authorization: Bearer afk_..." -> the key, or null if missing or malformed (doesn't even query the database)
export function readBearer(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return m && KEY_FORMAT.test(m[1]) ? m[1] : null;
}

// name the user gives the key (the database also checks 1 to 60 characters)
export const keyNameSchema = z.string().trim().min(1, "Dê um nome à chave.").max(60, "Use até 60 caracteres.");
