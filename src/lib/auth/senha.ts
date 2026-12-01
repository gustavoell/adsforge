// regras e mensagens da referência, na mesma ordem: a primeira que falhar é a mostrada
const ESPECIAL = /[!@#$%^&*()\-_=+[\]{}|;':",.<>/?`~]/;

export function erroSenha(senha: string, confirma: string): string | null {
  if (senha !== confirma) return "As senhas não coincidem";
  if (senha.length < 8) return "A senha deve ter pelo menos 8 caracteres";
  if (!/[A-Z]/.test(senha)) return "A senha deve conter pelo menos uma letra maiúscula";
  if (!/[a-z]/.test(senha)) return "A senha deve conter pelo menos uma letra minúscula";
  if (!/[0-9]/.test(senha)) return "A senha deve conter pelo menos um número";
  if (!ESPECIAL.test(senha)) return "A senha deve conter pelo menos um caractere especial (!@#$%^&*()_+-=[]'{}'|;':\",./<>?~`)";
  return null;
}

// medidor do esqueci a senha: 1 barra acesa a cada 3 caracteres; vermelho < 8, âmbar 8–11, verde ≥ 12
export function forcaSenha(len: number): { barras: number; nivel: "fraca" | "boa" | "forte"; texto: string } {
  const barras = Math.min(4, Math.floor(len / 3));
  if (len >= 12) return { barras, nivel: "forte", texto: "Senha forte" };
  if (len >= 8) return { barras, nivel: "boa", texto: "Boa senha" };
  return { barras, nivel: "fraca", texto: "Mínimo 8 caracteres" };
}
