// validations of the Alterar Senha / Alterar E-mail dialogs (reference texts); null = ok
export function validatePassword(newPassword: string, confirmation: string): string | null {
  if (newPassword.length < 8) return "A senha deve ter pelo menos 8 caracteres";
  if (newPassword !== confirmation) return "As senhas não coincidem";
  return null;
}

export function validateEmail(newEmail: string, confirmation: string, current: string): string | null {
  const e = newEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return "Informe um e-mail válido";
  if (e !== confirmation.trim().toLowerCase()) return "Os e-mails não coincidem";
  if (e === current.trim().toLowerCase()) return "O novo e-mail deve ser diferente do atual";
  return null;
}
