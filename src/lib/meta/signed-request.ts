import { createHmac, timingSafeEqual } from "node:crypto";

export type SignedRequest = { user_id: string; algorithm: string; issued_at?: number; [k: string]: unknown };

// signed_request dos callbacks da Meta: "assinatura.payload" em base64url; a assinatura é
// HMAC-SHA256 do payload (o texto base64url) com o App Secret. null = formato, algoritmo ou assinatura inválidos.
export function parseSignedRequest(signed: string, appSecret: string): SignedRequest | null {
  const parts = signed.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1] || !appSecret) return null; // segredo vazio: qualquer um assinaria
  const [sig, payload] = parts;
  const expected = createHmac("sha256", appSecret).update(payload).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data?.algorithm !== "HMAC-SHA256" || typeof data.user_id !== "string" || !data.user_id) return null;
    return data as SignedRequest;
  } catch {
    return null;
  }
}
