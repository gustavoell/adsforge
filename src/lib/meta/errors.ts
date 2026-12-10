import { MetaError } from "./client";

// The 6 permissions without which publishing breaks (the reference refuses the connection without them).
export const REQUIRED_PERMISSIONS = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list"] as const;

export const missingPermissions = (granted: string[]) => REQUIRED_PERMISSIONS.filter((p) => !granted.includes(p));

// our own error (no Meta text), already in Portuguese
export const localError = (kind: MetaError["kind"], text: string) => new MetaError(text, 0, kind, text);

export function missingPermissionsError(f: string[]): MetaError {
  return localError("permission", `Faltam permissões no token: ${f.join(", ")}. Gere o token de novo marcando todas.`);
}

// short Portuguese message for registration and sync; Meta's raw text comes in English
export function metaErrorMessage(e: unknown, fallback = "Falha inesperada ao falar com o Facebook."): string {
  if (!(e instanceof MetaError)) return fallback;
  if (e.raw === undefined) return e.userMessage; // our own or generic error, already in Portuguese
  if (/appsecret_proof/i.test(e.raw)) return "O Facebook recusou as credenciais: o token foi gerado em outro app. Gere o token escolhendo o app certo.";
  switch (e.kind) {
    case "auth": return "Token expirado ou inválido. Gere um novo token e use Atualizar token em Editar perfil › Apps.";
    case "permission": return "O Facebook recusou o acesso: faltam permissões no token ou o item não foi liberado para ele.";
    case "rate_limit": return "O Facebook pediu uma pausa (limite de chamadas). Tente de novo em alguns minutos; nada foi perdido.";
    case "temporary": return "O Facebook não respondeu agora. Tente de novo em alguns minutos.";
    case "invalid": return "O Facebook recusou os dados enviados. Confira o token e o App ID.";
    default: return "Não deu para falar com o Facebook. Tente de novo.";
  }
}
