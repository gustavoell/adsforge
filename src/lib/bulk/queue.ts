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
// AdsForge não tem). Parâmetro inválido (código 100) sem subcódigo conhecido é Unknown, como lá.
export const ERROR_KIND_LABEL: Record<string, string> = {
  checkpoint: "Checkpoint", app_dev: "App Dev Mode", conta_desativada: "Account Disabled", pagina_permissao: "Page Permission",
  pagamento: "Payment Required", limite_conta: "Ad Account Limit", conexao: "Token Expired", permissao: "User Permission",
  limite: "Rate Limited", temporario: "Transient", politica: "Policy Violation", cascata: "Cascade", infra: "AdsForge Infra", outro: "Unknown",
};
// itens antigos guardaram "invalido" (Invalid Parameter): hoje é Unknown
export const normalizeKind = (k: string | null): string | null => (k === "invalido" ? "outro" : k);
const KIND_MAP: Record<string, string> = { auth: "conexao", permission: "permissao", rate_limit: "limite", temporary: "temporario" };
// tabelas do classificador da referência: código/subcódigo, depois só o código, depois o texto da mensagem da Meta
const POR_SUB: Record<string, string> = Object.fromEntries(([
  ["limite_conta", "100/1359133 100/1487742 100/1487809 100/1885940"], ["pagamento", "100/1359188"],
  ["pagina_permissao", "100/1487169 100/1815645 100/3858749 100/1815014"], ["conta_desativada", "100/1885316"],
  ["permissao", "100/1359207 100/3858081 100/3858495 100/1815694 100/1341012 100/2490592 100/1870065 100/2238011 100/1772103"],
  ["checkpoint", "100/3858385"], ["app_dev", "100/1885183"], ["politica", "100/2859015 100/1404155 100/2446325"], ["temporario", "100/1885260"],
  ["limite", "80004/2446079"], ["conexao", "190/458 190/459 190/460 190/463 190/464 190/467 190/492"], ["infra", "100/3858258"],
  ["outro", "100/1815148 100/1885272 100/4834009 100/1611248"],
] as const).flatMap(([k, s]) => s.split(" ").map((c) => [c, k])));
const POR_COD: Record<number, string> = {
  294: "conta_desativada", 200: "permissao", 368: "politica", 1: "temporario", 2: "temporario", 500: "temporario",
  4: "limite", 17: "limite", 613: "limite", 80004: "limite", 80014: "limite",
  190: "conexao", 102: "conexao", 104: "conexao", 463: "conexao", 464: "conexao", 467: "conexao", 2500: "conexao",
};
// na ordem da referência; o marcador "[directads]" de lá não existe nas mensagens do AdsForge
const POR_TEXTO: [RegExp, string][] = [
  [/checkpoint|verify/, "checkpoint"], [/dev mode/, "app_dev"], [/account has been disabled/, "conta_desativada"], [/page permission/, "pagina_permissao"],
  [/payment method|no payment/, "pagamento"], [/reached the limit|max ad sets/, "limite_conta"], [/expired.*token|token.*expired/, "conexao"],
  [/user has not authorized|insufficient permission/, "permissao"], [/rate limit|too many calls/, "limite"], [/temporarily unavailable|transient/, "temporario"],
  [/policy|rejected/, "politica"], [/ad set failed|campaign failed/, "cascata"], [/cancelado|cancelled/, "infra"],
];
export const errorKindOf = (metaKind?: string | null, code?: number, subcode?: number, message?: string | null): string => {
  const texto = message?.toLowerCase() ?? "";
  return (code != null && (POR_SUB[`${code}/${subcode}`] ?? POR_COD[code]))
    || POR_TEXTO.find(([re]) => re.test(texto))?.[1]
    || (metaKind && KIND_MAP[metaKind]) || "outro";
};

// lote na lixeira só aceita restaurar; qualquer outra ação é recusada
export const jobActionAllowed = (deletedAt: string | null | undefined, allowDeleted = false): boolean => allowDeleted || !deletedAt;
