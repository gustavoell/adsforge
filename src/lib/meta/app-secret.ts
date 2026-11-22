import { decrypt } from "@/lib/crypto";

// Segredo para o appsecret_proof do token da conexão: `undefined` = o do nosso app (env);
// conexão "app" usa o segredo do app que emitiu o token (nunca cai no do env).
export function appSecretOf(c: { kind: string; app_secret_enc?: string | null }): string | undefined {
  if (c.kind !== "app") return undefined;
  if (!c.app_secret_enc) throw new Error("Conexão de app sem App Secret.");
  return decrypt(c.app_secret_enc);
}
