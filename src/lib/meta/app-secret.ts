import { decrypt } from "@/lib/crypto";

// Secret for the appsecret_proof of the connection token: `undefined` = our app's (env);
// an "app" connection uses the secret of the app that issued the token (never falls back to env);
// system user: with a stored secret (assisted creation) uses it; with another app's token and no secret returns "" = no proof.
export function appSecretOf(c: { kind: string; app_secret_enc?: string | null; app_id?: string | null }): string | undefined {
  if (c.kind === "system_user") {
    if (c.app_secret_enc) return decrypt(c.app_secret_enc);
    return c.app_id && c.app_id !== process.env.META_APP_ID ? "" : undefined;
  }
  if (c.kind !== "app") return undefined;
  if (!c.app_secret_enc) throw new Error("Conexão de app sem App Secret.");
  return decrypt(c.app_secret_enc);
}
