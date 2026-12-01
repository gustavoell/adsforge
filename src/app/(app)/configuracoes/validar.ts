// validações das janelas Alterar Senha / Alterar E-mail (textos da referência); null = ok
export function validarSenha(nova: string, confirma: string): string | null {
  if (nova.length < 8) return "A senha deve ter pelo menos 8 caracteres";
  if (nova !== confirma) return "As senhas não coincidem";
  return null;
}

export function validarEmail(novo: string, confirma: string, atual: string): string | null {
  const e = novo.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return "Informe um e-mail válido";
  if (e !== confirma.trim().toLowerCase()) return "Os e-mails não coincidem";
  if (e === atual.trim().toLowerCase()) return "O novo e-mail deve ser diferente do atual";
  return null;
}
