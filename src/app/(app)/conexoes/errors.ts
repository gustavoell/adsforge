// Profiles' ?erro= only accepts these codes: an outside link cannot put free text on the screen
export const ERRORS = {
  dados: "Dados inválidos.",
  sync: "A sincronização falhou. O motivo está no cartão do perfil.",
  remover: "Não foi possível excluir o perfil.",
  permissao: "Sem permissão para conectar perfis.",
  sessao: "Sessão de login inválida ou expirada. Tente conectar de novo.",
  cancelado: "O login com o Facebook foi cancelado.",
  permissoes: "Faltam permissões: no Facebook, libere todas as permissões pedidas e conecte de novo.",
  login: "Não foi possível concluir o login com o Facebook.",
} as const;
export type ErrorCode = keyof typeof ERRORS;
export const errorText = (c: string | undefined) => (c && Object.hasOwn(ERRORS, c) ? ERRORS[c as ErrorCode] : undefined);
