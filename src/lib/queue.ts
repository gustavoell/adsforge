import { ERROR_KIND_LABEL, normalizeKind } from "@/lib/bulk/queue";
// pure Queue rules (tests/fila.test.ts)
export const TABS = [
  { id: "todos", label: "Todos" }, { id: "rascunhos", label: "Rascunhos" }, { id: "fila", label: "Na Fila" },
  { id: "processando", label: "Processando" }, { id: "concluidos", label: "Concluídos" }, { id: "falha", label: "Com Falha" }, { id: "lixeira", label: "Lixeira" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

const GROUP: Record<string, TabId> = {
  draft: "rascunhos", queued: "fila", publishing: "fila", running: "processando",
  done: "concluidos", partial: "concluidos", failed: "falha",
};
export const tabOf = (status: string): TabId | null => GROUP[status] ?? null;
// the trash only shows deleted jobs; the other tabs hide them. Canceled ones only show in Todos.
// As in the reference, Concluídos has every finished job (even Falha Total) and Com Falha, those with a failed item (Parcial and Falha Total)
export const inTab = (status: string, tab: TabId, deleted = false) =>
  tab === "lixeira" ? deleted : !deleted && (tab === "todos" || (tab === "concluidos" ? ["done", "partial", "failed"].includes(status)
    : tab === "falha" ? ["partial", "failed"].includes(status) : GROUP[status] === tab));

export const LEVEL_LABEL = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" } as const;
export const ITEM_LABEL = { pending: "Pendente", running: "Executando", done: "Criado", failed: "Falhou", canceled: "Cancelado" } as const;

export type ExportItem = { job: string; level: string; name: string; account: string; status: string; error: string | null; errorKind?: string | null };
export const EXPORT_HEADER = ["Lote", "Nível", "Nome", "Conta", "Status", "Erro", "Classe do erro"];
export const exportRows = (items: ExportItem[]) => [
  EXPORT_HEADER,
  ...items.map((i) => [
    i.job, LEVEL_LABEL[i.level as keyof typeof LEVEL_LABEL] ?? i.level, i.name, i.account, ITEM_LABEL[i.status as keyof typeof ITEM_LABEL] ?? i.status, i.error ?? "", (i.errorKind && ERROR_KIND_LABEL[i.errorKind]) || "",
  ]),
];

// labels of the reference's Lance menu
export const BID_LABEL: Record<string, string> = {
  LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_MIN_ROAS: "ROAS mínimo", LOWEST_COST_WITHOUT_CAP: "Volume mais alto",
};

// color of the card's side border
export const accentOf = (status: string): string =>
  status === "done" ? "border-l-emerald-500" : status === "failed" ? "border-l-red-500" : status === "partial" ? "border-l-amber-500"
  : ["running", "queued", "publishing"].includes(status) ? "border-l-blue-500" : "border-l-zinc-500";

// page_id (the ad's payload->>pageId) feeds the "N pages" chip; without it the count stays at 0
export type ItemRow = { ad_account_id: string; level: string; status: string; error_kind: string | null; started_at: string | null; page_id?: string | null; next_attempt_at?: string | null };
export type Level = "campaign" | "adset" | "ad";
// the worker also reschedules pending items for infrastructure errors and videos still processing (worker/process-item.ts), waits that aren't Meta's
const META_WAIT_KINDS = new Set(["limite", "temporario"]);
// aggregates a job's items: accounts, done/total per level, error classes and duration (approx.: started_at is renewed on every write, so the last one counts as the end);
// resumesAt is the latest future reschedule among the items waiting on Meta
export function summarizeItems(rows: ItemRow[], now = Date.now()) {
  const levels = { campaign: { done: 0, total: 0 }, adset: { done: 0, total: 0 }, ad: { done: 0, total: 0 } };
  const accountIds = new Set<string>();
  const kinds = new Set<string>();
  const pages = new Set<string>();
  let first = Infinity, last = -Infinity, resumeAt = -Infinity;
  for (const r of rows) {
    accountIds.add(r.ad_account_id);
    const l = levels[r.level as Level];
    if (l) { l.total++; if (r.status === "done") l.done++; }
    if (r.page_id) pages.add(r.page_id);
    if (r.error_kind) kinds.add(normalizeKind(r.error_kind)!); // old "invalido" goes into the Unknown filter
    if (r.started_at) { const t = Date.parse(r.started_at); first = Math.min(first, t); last = Math.max(last, t); }
    if (r.status === "pending" && r.next_attempt_at && META_WAIT_KINDS.has(r.error_kind ?? "")) resumeAt = Math.max(resumeAt, Date.parse(r.next_attempt_at));
  }
  return {
    levels, accountIds: [...accountIds], kinds: [...kinds], pages: pages.size, durationMs: last >= first ? last - first : null, endedAt: last >= first ? new Date(last).toISOString() : null,
    resumesAt: resumeAt > now ? new Date(resumeAt).toISOString() : null,
  };
}

// "14:05" in the São Paulo time zone: server and browser format the same, no hydration mismatch
const timeFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
export const spTime = (iso: string): string => timeFormat.format(new Date(iso));

// reference format: "19s", "2m 0s" (always with seconds), "1h 0m" (always with minutes)
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// the reference's "Falha Total": finished job with planned ads and none created, even if campaigns were created
export const isTotalFailure = (status: string, ad: { done: number; total: number }) => ["done", "partial", "failed"].includes(status) && ad.total > 0 && ad.done === 0;

export const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// "Exportar filas" dialog: the reference's status codes; Parcial and Falha Total count as COMPLETED (as in its panel)
export const EXPORT_STATUSES = ["DRAFT", "SUBMITTING", "PENDING", "QUEUED", "PROCESSING", "PAUSED_RATE_LIMIT", "COMPLETED", "FAILED", "CANCELLED"] as const;
const REFERENCE_STATUS: Record<string, string> = { draft: "DRAFT", publishing: "SUBMITTING", queued: "QUEUED", running: "PROCESSING", done: "COMPLETED", partial: "COMPLETED", failed: "COMPLETED", canceled: "CANCELLED" };
export type ExportFilter = {
  from: string; to: string; dateField: "criacao" | "inicio" | "conclusao"; profile: string; account: string; name: string; id: string; status: string[];
  result: "todos" | "com_falhas" | "sem_falhas" | "sucesso_total" | "falha_total"; trash: boolean; includeTests?: boolean;
};
export type ExportJob = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; publishedAt?: string | null; endedAt?: string | null;
  deleted: boolean; isWarmupTest?: boolean; connectionName: string | null; accounts: string; accountIds: string[]; levels: { ad: { done: number; total: number } };
};
export function matchesWarmupFilter(isWarmupTest: boolean | undefined, showWarmupTests: boolean): boolean {
  return showWarmupTests || !isWarmupTest;
}
// the dialog's filters applied to the screen's jobs; De/Até are local days (yyyy-mm-dd), Até inclusive
export function filterExportJobs<T extends ExportJob>(jobs: T[], f: ExportFilter): T[] {
  const fromMs = f.from ? new Date(`${f.from}T00:00`).getTime() : -Infinity;
  const toMs = f.to ? new Date(`${f.to}T00:00`).getTime() + 86_400_000 : Infinity;
  const contains = (text: string, q: string) => norm(text).includes(norm(q.trim()));
  const showTests = f.includeTests ?? true;
  return jobs.filter((j) => {
    const endedAt = ["done", "partial", "failed"].includes(j.status) ? j.endedAt : null;
    const t = Date.parse((f.dateField === "criacao" ? j.createdAt : f.dateField === "inicio" ? j.publishedAt : endedAt) ?? "");
    const resultMatches = { todos: true, com_falhas: j.failed > 0, sem_falhas: j.failed === 0, sucesso_total: j.total > 0 && j.done === j.total, falha_total: isTotalFailure(j.status, j.levels.ad) }[f.result];
    return (f.trash || !j.deleted) && matchesWarmupFilter(j.isWarmupTest, showTests) && resultMatches
      && (!(f.from || f.to) || (t >= fromMs && t < toMs))
      && (!f.profile.trim() || contains(j.connectionName ?? "", f.profile))
      && (!f.account.trim() || contains(j.accounts, f.account))
      && (!f.name.trim() || contains(j.name, f.name))
      && (!f.id.trim() || j.id.startsWith(f.id.trim().toLowerCase()))
      && (!f.status.length || f.status.includes(REFERENCE_STATUS[j.status] ?? ""));
  });
}
// Mode B ("Resumo por fila"): 1 row per job
export const summaryRows = (jobs: ExportJob[]) => [
  ["Fila", "ID", "Status", "Perfil", "Contas", "Total", "Criados", "Falhas", "Criada em", "Iniciada em", "Concluída em"],
  ...jobs.map((j) => [j.name, j.id, REFERENCE_STATUS[j.status] ?? j.status, j.connectionName ?? "", j.accountIds.length, j.total, j.done, j.failed, j.createdAt, j.publishedAt ?? "", (["done", "partial", "failed"].includes(j.status) && j.endedAt) || ""]),
];

export function relativeTime(iso: string, now = Date.now()): string {
  // same ranges and wording as the reference ("há 12 minutos", "há cerca de 10 horas")
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 30) return "há menos de um minuto";
  const m = Math.max(1, Math.round(s / 60));
  if (m < 45) return `há ${m} ${m === 1 ? "minuto" : "minutos"}`;
  const h = Math.max(1, Math.round(m / 60));
  if (m < 1440) return `há cerca de ${h} ${h === 1 ? "hora" : "horas"}`;
  if (m < 2520) return "há 1 dia";
  return `há ${Math.round(m / 1440)} dias`;
}

// the reference's friendly line per Meta code/subcode (only those seen there); without one the raw message applies
const FRIENDLY_ERRORS: Record<string, string> = { "100/1359207": "Público personalizado indisponível — foi removido pelo proprietário ou expirou." };
export const friendlyError = (code?: number | null, subcode?: number | null): string | undefined => (code == null ? undefined : FRIENDLY_ERRORS[`${code}/${subcode ?? ""}`]);

// bar widths (%): green = created, red = failed; pct = finished work
export function progressSegments(done: number, failed: number, total: number) {
  if (!total) return { donePct: 0, failPct: 0, pct: 0 };
  const donePct = Math.min(100, (done / total) * 100);
  const failPct = Math.min(100 - donePct, (failed / total) * 100);
  return { donePct, failPct, pct: Math.min(100, Math.round(((done + failed) / total) * 100)) };
}
