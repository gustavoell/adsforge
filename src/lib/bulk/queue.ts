// Regras puras da Fila.

// "Tentar de novo": só zera a tentativa. NUNCA mexe em needs_check/fb_id — o worker confere na Meta antes de reenviar.
export const RETRY_RESET = { status: "pending", attempts: 0, next_attempt_at: null, error: null, error_kind: null } as const;

export const STUCK_MS = 5 * 60_000;
export const isStuckPublishing = (status: string, publishingAt: string | null, now = Date.now()): boolean =>
  status === "publishing" && (!publishingAt || now - new Date(publishingAt).getTime() > STUCK_MS);

export const ACTIVE_JOB = new Set(["publishing", "queued", "running"]);
export const hasActiveJob = (jobs: { status: string }[]): boolean => jobs.some((j) => ACTIVE_JOB.has(j.status));

export const JOB_LABEL: Record<string, string> = {
  draft: "Rascunho", publishing: "Publicando", queued: "Na fila", running: "Em andamento",
  done: "Concluído", partial: "Parcial", failed: "Falhou", canceled: "Cancelado",
};

// lixeira: só lote parado (nunca na fila, rodando ou publicando)
export const TRASHABLE = new Set(["draft", "done", "partial", "failed", "canceled"]);
export const canTrash = (status: string): boolean => TRASHABLE.has(status);

// MetaError.kind -> classe de erro guardada no item
export const ERROR_KIND_LABEL: Record<string, string> = {
  conexao: "Conexão", permissao: "Permissão", limite: "Limite da Meta", invalido: "Dados inválidos", temporario: "Temporário", outro: "Outro",
};
const KIND_MAP: Record<string, string> = { auth: "conexao", permission: "permissao", rate_limit: "limite", invalid: "invalido", temporary: "temporario" };
export const errorKindOf = (metaKind?: string | null): string => (metaKind && KIND_MAP[metaKind]) || "outro";

// lote na lixeira só aceita restaurar; qualquer outra ação é recusada
export const jobActionAllowed = (deletedAt: string | null | undefined, allowDeleted = false): boolean => allowDeleted || !deletedAt;
