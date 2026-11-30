// Regras puras da Fila.

// "Tentar de novo": só zera a tentativa. NUNCA mexe em needs_check/fb_id — o worker confere na Meta antes de reenviar.
export const RETRY_RESET = { status: "pending", attempts: 0, next_attempt_at: null, error: null, error_kind: null } as const;

export const STUCK_MS = 5 * 60_000;
export const isStuckPublishing = (status: string, publishingAt: string | null, now = Date.now()): boolean =>
  status === "publishing" && (!publishingAt || now - new Date(publishingAt).getTime() > STUCK_MS);

export const ACTIVE_JOB = new Set(["publishing", "queued", "running"]);
export const hasActiveJob = (jobs: { status: string }[]): boolean => jobs.some((j) => ACTIVE_JOB.has(j.status));
// lotes que estavam publicando/na fila/rodando na leitura anterior e não estão mais (terminaram ou foram cancelados)
export const leftActive = (before: { id: string; status: string }[], after: { id: string; status: string }[]): string[] => {
  const was = new Map(before.map((j) => [j.id, j.status]));
  return after.filter((j) => ACTIVE_JOB.has(was.get(j.id) ?? "") && !ACTIVE_JOB.has(j.status)).map((j) => j.id);
};

// selo do lote com os nomes da referência
export const JOB_LABEL: Record<string, string> = {
  draft: "Rascunho", publishing: "Enviando", queued: "Na fila", running: "Processando",
  done: "Concluído", partial: "Parcial", failed: "Falha Total", canceled: "Cancelado",
};

// lixeira: só lote parado (nunca na fila, rodando ou publicando)
export const TRASHABLE = new Set(["draft", "done", "partial", "failed", "canceled"]);
export const canTrash = (status: string): boolean => TRASHABLE.has(status);

// classe de erro guardada no item; rótulos e ordem do menu da referência (sem Catalog Failed e Proxy Failed, recursos que o
// AdsForge não tem). Parâmetro inválido (código 100) é Unknown, como lá.
// shortcut: Account Disabled, Page Permission, Payment Required e Ad Account Limit ainda não são reconhecidas (falta conferir os
// códigos/subcódigos da Meta de cada uma) e Infra depende do worker gravar "infra" nas falhas fora da Meta; até lá caem em outra classe
export const ERROR_KIND_LABEL: Record<string, string> = {
  checkpoint: "Checkpoint", app_dev: "App Dev Mode", conta_desativada: "Account Disabled", pagina_permissao: "Page Permission",
  pagamento: "Payment Required", limite_conta: "Ad Account Limit", conexao: "Token Expired", permissao: "User Permission",
  limite: "Rate Limited", temporario: "Transient", politica: "Policy Violation", cascata: "Cascade", infra: "AdsForge Infra", outro: "Unknown",
};
// itens antigos guardaram "invalido" (Invalid Parameter): hoje é Unknown
export const normalizeKind = (k: string | null): string | null => (k === "invalido" ? "outro" : k);
const KIND_MAP: Record<string, string> = { auth: "conexao", permission: "permissao", rate_limit: "limite", temporary: "temporario" };
// MetaError.kind (+ code/subcode quando houver): 190 com 459/464 = perfil em checkpoint ou não confirmado; 1885183 = app em modo
// de desenvolvimento; 368 = bloqueio por política
export const errorKindOf = (metaKind?: string | null, code?: number, subcode?: number): string =>
  code === 190 && (subcode === 459 || subcode === 464) ? "checkpoint"
  : subcode === 1885183 ? "app_dev"
  : code === 368 ? "politica"
  : (metaKind && KIND_MAP[metaKind]) || "outro";

// lote na lixeira só aceita restaurar; qualquer outra ação é recusada
export const jobActionAllowed = (deletedAt: string | null | undefined, allowDeleted = false): boolean => allowDeleted || !deletedAt;
