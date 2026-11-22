// Regras puras da Fila.

// "Tentar de novo": só zera a tentativa. NUNCA mexe em needs_check/fb_id — o worker confere na Meta antes de reenviar.
export const RETRY_RESET = { status: "pending", attempts: 0, next_attempt_at: null, error: null } as const;

export const STUCK_MS = 5 * 60_000;
export const isStuckPublishing = (status: string, publishingAt: string | null, now = Date.now()): boolean =>
  status === "publishing" && (!publishingAt || now - new Date(publishingAt).getTime() > STUCK_MS);

export const ACTIVE_JOB = new Set(["publishing", "queued", "running"]);
export const hasActiveJob = (jobs: { status: string }[]): boolean => jobs.some((j) => ACTIVE_JOB.has(j.status));

export const JOB_LABEL: Record<string, string> = {
  draft: "Rascunho", publishing: "Publicando", queued: "Na fila", running: "Em andamento",
  done: "Concluído", partial: "Parcial", failed: "Falhou", canceled: "Cancelado",
};
