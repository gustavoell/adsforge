import { MetaError } from "./client";

// As 6 permissões sem as quais publicar quebra (a referência recusa a conexão sem elas).
export const PERMISSOES_OBRIGATORIAS = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list"] as const;

export const faltando = (concedidas: string[]) => PERMISSOES_OBRIGATORIAS.filter((p) => !concedidas.includes(p));

// erro nosso (sem texto da Meta), já em português
export const erroNosso = (kind: MetaError["kind"], texto: string) => new MetaError(texto, 0, kind, texto);

export function semPermissoes(f: string[]): MetaError {
  return erroNosso("permission", `Faltam permissões no token: ${f.join(", ")}. Gere o token de novo marcando todas.`);
}

// mensagem curta em português para cadastro e sincronização; o texto cru da Meta vem em inglês
export function mensagemMeta(e: unknown, padrao = "Falha inesperada ao falar com o Facebook."): string {
  if (!(e instanceof MetaError)) return padrao;
  if (e.raw === undefined) return e.userMessage; // erro nosso ou genérico, já em português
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
