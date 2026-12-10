// rules and messages from the reference, in the same order: the first one that fails is shown
const SPECIAL = /[!@#$%^&*()\-_=+[\]{}|;':",.<>/?`~]/;

export function passwordError(password: string, confirmation: string): string | null {
  if (password !== confirmation) return "As senhas não coincidem";
  if (password.length < 8) return "A senha deve ter pelo menos 8 caracteres";
  if (!/[A-Z]/.test(password)) return "A senha deve conter pelo menos uma letra maiúscula";
  if (!/[a-z]/.test(password)) return "A senha deve conter pelo menos uma letra minúscula";
  if (!/[0-9]/.test(password)) return "A senha deve conter pelo menos um número";
  if (!SPECIAL.test(password)) return "A senha deve conter pelo menos um caractere especial (!@#$%^&*()_+-=[]'{}'|;':\",./<>?~`)";
  return null;
}

// forgot-password meter: 1 bar lit every 3 characters; red < 8, amber 8–11, green ≥ 12
export function passwordStrength(len: number): { bars: number; level: "fraca" | "boa" | "forte"; text: string } {
  const bars = Math.min(4, Math.floor(len / 3));
  if (len >= 12) return { bars, level: "forte", text: "Senha forte" };
  if (len >= 8) return { bars, level: "boa", text: "Boa senha" };
  return { bars, level: "fraca", text: "Mínimo 8 caracteres" };
}
