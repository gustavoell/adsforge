// ?erro= de Perfis só aceita estes códigos: um link de fora não consegue pôr texto livre na tela
export const ERROS = {
  dados: "Dados inválidos.",
  sync: "A sincronização falhou. O motivo está no cartão do perfil.",
  remover: "Não foi possível excluir o perfil.",
  permissao: "Sem permissão para conectar perfis.",
  sessao: "Sessão de login inválida ou expirada. Tente conectar de novo.",
  cancelado: "O login com o Facebook foi cancelado.",
  permissoes: "Faltam permissões: no Facebook, libere todas as permissões pedidas e conecte de novo.",
  login: "Não foi possível concluir o login com o Facebook.",
} as const;
export type CodigoErro = keyof typeof ERROS;
export const textoErro = (c: string | undefined) => (c && Object.hasOwn(ERROS, c) ? ERROS[c as CodigoErro] : undefined);
