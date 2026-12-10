import { ERROR_KIND_LABEL, normalizeKind } from "@/lib/bulk/queue";
// regras puras da Fila (tests/fila.test.ts)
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
// lixeira só mostra lotes apagados; as outras abas os escondem. Cancelados aparecem só em Todos.
// Como na referência, Concluídos traz todo lote terminado (até Falha Total) e Com Falha, os que têm item falho (Parcial e Falha Total)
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

// rótulos do menu Lance da referência
export const BID_LABEL: Record<string, string> = {
  LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_MIN_ROAS: "ROAS mínimo", LOWEST_COST_WITHOUT_CAP: "Volume mais alto",
};

// cor da borda lateral do cartão
export const accentOf = (status: string): string =>
  status === "done" ? "border-l-emerald-500" : status === "failed" ? "border-l-red-500" : status === "partial" ? "border-l-amber-500"
  : ["running", "queued", "publishing"].includes(status) ? "border-l-blue-500" : "border-l-zinc-500";

// page_id (payload->>pageId do anúncio) alimenta o chip "N pages"; sem ele a contagem fica em 0
export type ItemRow = { ad_account_id: string; level: string; status: string; error_kind: string | null; started_at: string | null; page_id?: string | null; next_attempt_at?: string | null };
export type Level = "campaign" | "adset" | "ad";
// o worker também reagenda item pendente por erro de infraestrutura e por vídeo em processamento (worker/process-item.ts), esperas que não são da Meta
const ESPERA_META = new Set(["limite", "temporario"]);
// agrega os itens de um lote: contas, done/total por nível, classes de erro e duração (aprox.: started_at é renovado a cada escrita, então o último vale como fim);
// retomaEm é o reagendamento futuro mais tardio dos itens que esperam a Meta
export function summarizeItems(rows: ItemRow[], now = Date.now()) {
  const levels = { campaign: { done: 0, total: 0 }, adset: { done: 0, total: 0 }, ad: { done: 0, total: 0 } };
  const accountIds = new Set<string>();
  const kinds = new Set<string>();
  const pages = new Set<string>();
  let first = Infinity, last = -Infinity, retoma = -Infinity;
  for (const r of rows) {
    accountIds.add(r.ad_account_id);
    const l = levels[r.level as Level];
    if (l) { l.total++; if (r.status === "done") l.done++; }
    if (r.page_id) pages.add(r.page_id);
    if (r.error_kind) kinds.add(normalizeKind(r.error_kind)!); // "invalido" antigo entra no filtro Unknown
    if (r.started_at) { const t = Date.parse(r.started_at); first = Math.min(first, t); last = Math.max(last, t); }
    if (r.status === "pending" && r.next_attempt_at && ESPERA_META.has(r.error_kind ?? "")) retoma = Math.max(retoma, Date.parse(r.next_attempt_at));
  }
  return {
    levels, accountIds: [...accountIds], kinds: [...kinds], pages: pages.size, durationMs: last >= first ? last - first : null, endedAt: last >= first ? new Date(last).toISOString() : null,
    retomaEm: retoma > now ? new Date(retoma).toISOString() : null,
  };
}

// "14:05" no fuso de São Paulo: servidor e navegador formatam igual, sem diferença na hidratação
const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
export const horaSP = (iso: string): string => fmtHora.format(new Date(iso));

// formato da referência: "19s", "2m 0s" (sempre com segundos), "1h 0m" (sempre com minutos)
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// "Falha Total" da referência: lote terminado com anúncios planejados e nenhum criado, mesmo que campanhas tenham sido criadas
export const falhaTotal = (status: string, ad: { done: number; total: number }) => ["done", "partial", "failed"].includes(status) && ad.total > 0 && ad.done === 0;

export const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// janela "Exportar filas": códigos de status da referência; Parcial e Falha Total contam como COMPLETED (como no painel de lá)
export const STATUS_EXPORT = ["DRAFT", "SUBMITTING", "PENDING", "QUEUED", "PROCESSING", "PAUSED_RATE_LIMIT", "COMPLETED", "FAILED", "CANCELLED"] as const;
const STATUS_REF: Record<string, string> = { draft: "DRAFT", publishing: "SUBMITTING", queued: "QUEUED", running: "PROCESSING", done: "COMPLETED", partial: "COMPLETED", failed: "COMPLETED", canceled: "CANCELLED" };
export type FiltroExport = {
  de: string; ate: string; data: "criacao" | "inicio" | "conclusao"; perfil: string; conta: string; nome: string; id: string; status: string[];
  resultado: "todos" | "com_falhas" | "sem_falhas" | "sucesso_total" | "falha_total"; lixeira: boolean; incluirTestes?: boolean;
};
export type LoteExport = {
  id: string; name: string; status: string; total: number; done: number; failed: number; createdAt: string; publishedAt?: string | null; endedAt?: string | null;
  deleted: boolean; isWarmupTest?: boolean; connectionName: string | null; accounts: string; accountIds: string[]; levels: { ad: { done: number; total: number } };
};
export function matchesWarmupFilter(isWarmupTest: boolean | undefined, showWarmupTests: boolean): boolean {
  return showWarmupTests || !isWarmupTest;
}
// filtros da janela aplicados aos lotes da tela; De/Até são dias locais (yyyy-mm-dd), Até inclusive
export function filtrarExport<T extends LoteExport>(lotes: T[], f: FiltroExport): T[] {
  const de = f.de ? new Date(`${f.de}T00:00`).getTime() : -Infinity;
  const ate = f.ate ? new Date(`${f.ate}T00:00`).getTime() + 86_400_000 : Infinity;
  const tem = (texto: string, q: string) => norm(texto).includes(norm(q.trim()));
  const showTestes = f.incluirTestes ?? true;
  return lotes.filter((j) => {
    const fim = ["done", "partial", "failed"].includes(j.status) ? j.endedAt : null;
    const t = Date.parse((f.data === "criacao" ? j.createdAt : f.data === "inicio" ? j.publishedAt : fim) ?? "");
    const resultado = { todos: true, com_falhas: j.failed > 0, sem_falhas: j.failed === 0, sucesso_total: j.total > 0 && j.done === j.total, falha_total: falhaTotal(j.status, j.levels.ad) }[f.resultado];
    return (f.lixeira || !j.deleted) && matchesWarmupFilter(j.isWarmupTest, showTestes) && resultado
      && (!(f.de || f.ate) || (t >= de && t < ate))
      && (!f.perfil.trim() || tem(j.connectionName ?? "", f.perfil))
      && (!f.conta.trim() || tem(j.accounts, f.conta))
      && (!f.nome.trim() || tem(j.name, f.nome))
      && (!f.id.trim() || j.id.startsWith(f.id.trim().toLowerCase()))
      && (!f.status.length || f.status.includes(STATUS_REF[j.status] ?? ""));
  });
}
// Modo B ("Resumo por fila"): 1 linha por lote
export const resumoRows = (lotes: LoteExport[]) => [
  ["Fila", "ID", "Status", "Perfil", "Contas", "Total", "Criados", "Falhas", "Criada em", "Iniciada em", "Concluída em"],
  ...lotes.map((j) => [j.name, j.id, STATUS_REF[j.status] ?? j.status, j.connectionName ?? "", j.accountIds.length, j.total, j.done, j.failed, j.createdAt, j.publishedAt ?? "", (["done", "partial", "failed"].includes(j.status) && j.endedAt) || ""]),
];

export function relativeTime(iso: string, now = Date.now()): string {
  // mesmas faixas e palavras da referência ("há 12 minutos", "há cerca de 10 horas")
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 30) return "há menos de um minuto";
  const m = Math.max(1, Math.round(s / 60));
  if (m < 45) return `há ${m} ${m === 1 ? "minuto" : "minutos"}`;
  const h = Math.max(1, Math.round(m / 60));
  if (m < 1440) return `há cerca de ${h} ${h === 1 ? "hora" : "horas"}`;
  if (m < 2520) return "há 1 dia";
  return `há ${Math.round(m / 1440)} dias`;
}

// linha amigável da referência por código/subcódigo da Meta (só as que foram vistas lá); sem ela vale a mensagem crua
const ERRO_AMIGAVEL: Record<string, string> = { "100/1359207": "Público personalizado indisponível — foi removido pelo proprietário ou expirou." };
export const erroAmigavel = (code?: number | null, subcode?: number | null): string | undefined => (code == null ? undefined : ERRO_AMIGAVEL[`${code}/${subcode ?? ""}`]);

// larguras (%) da barra: verde = criados, vermelho = falhas; pct = trabalho terminado
export function progressSegments(done: number, failed: number, total: number) {
  if (!total) return { donePct: 0, failPct: 0, pct: 0 };
  const donePct = Math.min(100, (done / total) * 100);
  const failPct = Math.min(100 - donePct, (failed / total) * 100);
  return { donePct, failPct, pct: Math.min(100, Math.round(((done + failed) / total) * 100)) };
}
