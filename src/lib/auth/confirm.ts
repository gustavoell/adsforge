export type ConfirmType = "invite" | "recovery" | "email_change";

// validates the email link parameters; null = invalid link
export function parseConfirm(p: URLSearchParams): { tokenHash: string; type: ConfirmType } | null {
  const tokenHash = p.get("token_hash");
  const type = p.get("type");
  if (!tokenHash || (type !== "invite" && type !== "recovery" && type !== "email_change")) return null;
  return { tokenHash, type };
}

// email change goes back to the Account tab; invite and reset go to set the password
export const confirmTarget = (ok: boolean, type?: ConfirmType) =>
  type === "email_change" ? (ok ? "/configuracoes?aba=conta" : "/configuracoes?aba=conta&erro=link") : ok ? "/definir-senha" : "/definir-senha?erro=link";
