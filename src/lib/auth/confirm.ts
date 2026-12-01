export type ConfirmType = "invite" | "recovery" | "email_change";

// valida os parâmetros do link de e-mail; null = link inválido
export function parseConfirm(p: URLSearchParams): { tokenHash: string; type: ConfirmType } | null {
  const tokenHash = p.get("token_hash");
  const type = p.get("type");
  if (!tokenHash || (type !== "invite" && type !== "recovery" && type !== "email_change")) return null;
  return { tokenHash, type };
}

// troca de e-mail volta para a aba Conta; convite e redefinição vão definir a senha
export const confirmTarget = (ok: boolean, type?: ConfirmType) =>
  type === "email_change" ? (ok ? "/configuracoes?aba=conta" : "/configuracoes?aba=conta&erro=link") : ok ? "/definir-senha" : "/definir-senha?erro=link";
