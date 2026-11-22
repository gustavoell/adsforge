export type ConfirmType = "invite" | "recovery";

// valida os parâmetros do link de e-mail; null = link inválido
export function parseConfirm(p: URLSearchParams): { tokenHash: string; type: ConfirmType } | null {
  const tokenHash = p.get("token_hash");
  const type = p.get("type");
  if (!tokenHash || (type !== "invite" && type !== "recovery")) return null;
  return { tokenHash, type };
}

export const confirmTarget = (ok: boolean) => (ok ? "/definir-senha" : "/login?erro=link");
