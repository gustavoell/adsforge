// Pure rules for the Campaigns screen: period, delivery status, metrics, filters and saved views (tests/campanhas.test.ts)
export type CampaignRow = { status: string; effective: string; name: string; id: string; spend: number; impressions: number; accountName?: string };

// the reference's periods: quick button label, trigger text and Meta date_preset
export const CAMPAIGN_PERIODS = {
  today: { quickLabel: "hoje", triggerLabel: "hoje", preset: "today" },
  yesterday: { quickLabel: "Ontem", triggerLabel: "Ontem", preset: "yesterday" },
  "7d": { quickLabel: "7 dias", triggerLabel: "Últimos 7 dias", preset: "last_7d" },
  "30d": { quickLabel: "30 dias", triggerLabel: "Últimos 30 dias", preset: "last_30d" },
  "90d": { quickLabel: "90 dias", triggerLabel: "Últimos 90 dias", preset: "last_90d" },
  lifetime: { quickLabel: "Todo período", triggerLabel: "Todo período", preset: "maximum" },
} as const;
export type CampaignPeriod = keyof typeof CAMPAIGN_PERIODS;
export const DEFAULT_PERIOD: CampaignPeriod = "today";
export const isCampaignPeriod = (p: unknown): p is CampaignPeriod => typeof p === "string" && p in CAMPAIGN_PERIODS;

// the reference's Delivery buckets, in the status filter's order
export const BUCKETS = [
  { id: "drafts", label: "Rascunho", tip: "Item ainda não foi publicado no Facebook", dotClass: "border-success bg-transparent" },
  { id: "pending", label: "Pendente", tip: "Em análise pelo Facebook. Pode levar até 24 horas", dotClass: "border-muted-foreground/60 bg-transparent" },
  { id: "active", label: "Ativa", tip: "Veiculando normalmente e recebendo impressões", dotClass: "border-success bg-success" },
  { id: "inactive", label: "Inativa", tip: "Pausada porque a campanha ou o conjunto pai está pausado", dotClass: "border-muted-foreground/40 bg-muted-foreground/40" },
  { id: "notDelivering", label: "Não veiculando", tip: "Existem problemas impedindo a veiculação. Verifique o Gerenciador de Anúncios", dotClass: "border-muted-foreground/60 bg-muted-foreground/60" },
  { id: "deleted", label: "Excluída", tip: "Item foi excluído e não pode mais ser reativado", dotClass: "border-muted-foreground/80 bg-muted-foreground/80" },
  { id: "completed", label: "Concluída", tip: "Encerrada ou arquivada. Não veicula mais", dotClass: "border-muted-foreground/60 bg-muted-foreground/60" },
  { id: "off", label: "Desativada", tip: "Pausada manualmente. Use o toggle para reativar", dotClass: "border-muted-foreground/60 bg-transparent" },
] as const;
export type Bucket = (typeof BUCKETS)[number]["id"];
export const ALL_BUCKETS: Bucket[] = BUCKETS.map((b) => b.id);

export function bucketOf(effective: string): Bucket {
  switch ((effective ?? "").toUpperCase()) {
    case "ACTIVE": return "active";
    case "DELETED": return "deleted";
    case "ARCHIVED": return "completed";
    case "IN_PROCESS": case "PENDING_REVIEW": case "PREAPPROVED": return "pending";
    case "WITH_ISSUES": case "DISAPPROVED": case "PENDING_BILLING_INFO": return "notDelivering";
    case "CAMPAIGN_PAUSED": case "ADSET_PAUSED": return "inactive";
    default: return "off"; // PAUSED and unknown ones, as in the reference
  }
}

// status filter trigger text
export const statusLabel = (s: Bucket[]): string =>
  s.length === BUCKETS.length ? "Todos os Status" : !s.length ? "Nenhum status" : s.length === 1 ? BUCKETS.find((b) => b.id === s[0])!.label : `${s.length} status`;

// ---------- metrics (same action_types as the reference) ----------
type Actions = { action_type: string; value: string }[] | undefined;
export const ACTION_TYPES = {
  pageView: ["landing_page_view"],
  viewContent: ["omni_view_content", "offsite_conversion.fb_pixel_view_content", "view_content"],
  addToCart: ["omni_add_to_cart", "offsite_conversion.fb_pixel_add_to_cart", "add_to_cart"],
  checkout: ["omni_initiated_checkout", "offsite_conversion.fb_pixel_initiate_checkout", "initiate_checkout"],
  paymentInfo: ["omni_add_payment_info", "offsite_conversion.fb_pixel_add_payment_info", "add_payment_info"],
  purchase: ["omni_purchase", "offsite_conversion.fb_pixel_purchase", "purchase"],
  lead: ["lead", "offsite_conversion.fb_pixel_lead"],
} as const;
export type ActionKind = keyof typeof ACTION_TYPES;

// the first present type wins (doesn't sum: omni_* already aggregates pixel + app)
export function actionValue(l: Actions, types: readonly string[]): number {
  for (const t of types) {
    const a = l?.find((x) => x.action_type === t);
    if (a) return Number(a.value) || 0;
  }
  return 0;
}

// ROAS and sales value: Meta's purchase_roas when present; otherwise purchase value / spend
export function roasAndValue(spend: number, purchaseRoas: Actions, actionValues: Actions): { roas: number; value: number } {
  const r = actionValue(purchaseRoas, ACTION_TYPES.purchase);
  if (r > 0) return { roas: r, value: r * spend };
  const purchaseValue = actionValue(actionValues, ACTION_TYPES.purchase);
  return { roas: spend > 0 && purchaseValue > 0 ? purchaseValue / spend : 0, value: purchaseValue };
}

// ---------- views and filters ----------
export const VIEWS = [
  { id: "todas", label: "Todas" },
  { id: "gastando", label: "Gastando" },
  { id: "sem_entrega", label: "Sem entrega" },
  { id: "reprovados", label: "Reprovados" },
] as const;
export type ViewId = (typeof VIEWS)[number]["id"];

export function inView(r: CampaignRow, v: ViewId): boolean {
  if (v === "gastando") return r.spend > 0;
  if (v === "sem_entrega") return r.effective === "ACTIVE" && r.impressions === 0;
  if (v === "reprovados") return r.effective === "DISAPPROVED";
  return true;
}

export const viewCounts = (rows: CampaignRow[]): Record<ViewId, number> =>
  Object.fromEntries(VIEWS.map((v) => [v.id, rows.filter((r) => inView(r, v.id)).length])) as Record<ViewId, number>;

export type Filters = { status: Bucket[]; reprovados: boolean; q: string; visao: ViewId; periodo: string; contas: string[] };
export const DEFAULT_FILTERS: Filters = { status: ALL_BUCKETS, reprovados: false, q: "", visao: "todas", periodo: DEFAULT_PERIOD, contas: [] };

export function filterRows<T extends CampaignRow>(rows: T[], f: Pick<Filters, "status" | "reprovados" | "q" | "visao">): T[] {
  const t = f.q.trim().toLowerCase();
  return rows.filter((r) =>
    inView(r, f.visao) &&
    f.status.includes(bucketOf(r.effective)) &&
    (!f.reprovados || r.effective === "DISAPPROVED") &&
    (!t || r.name.toLowerCase().includes(t) || r.id.includes(t) || !!r.accountName?.toLowerCase().includes(t)));
}

// views saved before the bucket filter stored "todos" | "ativas" | "pausadas"
const LEGACY_STATUS: Record<string, Bucket[]> = { todos: ALL_BUCKETS, ativas: ["active"], pausadas: ["off"] };
const statusOf = (v: unknown): Bucket[] | null =>
  typeof v === "string" ? LEGACY_STATUS[v] ?? null : Array.isArray(v) && v.every((x) => ALL_BUCKETS.includes(x)) ? v : null;

// ---------- saved views (localStorage) ----------
export type SavedView = { name: string; filtros: Filters };
type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "adsforge:visoes-campanhas";
const MAX_SAVED = 12;

const isValidView = (v: unknown): v is SavedView => {
  const f = (v as SavedView | null)?.filtros;
  return !!v && typeof (v as SavedView).name === "string" && !!f && !!statusOf(f.status) &&
    typeof f.reprovados === "boolean" && typeof f.q === "string" && VIEWS.some((x) => x.id === f.visao) &&
    typeof f.periodo === "string" && Array.isArray(f.contas) && f.contas.every((c) => typeof c === "string");
};

export function loadViews(store: Store | null): SavedView[] {
  try {
    const l = JSON.parse(store?.getItem(KEY) ?? "null");
    return Array.isArray(l) ? l.filter(isValidView).slice(0, MAX_SAVED).map((v) => ({ ...v, filtros: { ...v.filtros, status: statusOf(v.filtros.status)! } })) : [];
  } catch { return []; }
}

// the same name replaces the old view; over the limit, drops the oldest
export function saveView(store: Store | null, name: string, filters: Filters): SavedView[] {
  const n = name.trim().slice(0, 40);
  if (!n) return loadViews(store);
  const next = [...loadViews(store).filter((v) => v.name !== n), { name: n, filtros: filters }].slice(-MAX_SAVED);
  try { store?.setItem(KEY, JSON.stringify(next)); } catch { /* quota/private mode: ignore */ }
  return next;
}

// ---------- screen memory (accounts, period, tab, status), as the reference keeps between visits ----------
export type ScreenMemory = { contas: string[]; periodo: CampaignPeriod; aba: "campaign" | "adset" | "ad"; status: Bucket[] };
const MEMORY_KEY = "adsforge:campanhas";
export function readMemory(store: Pick<Storage, "getItem"> | null): Partial<ScreenMemory> {
  try {
    const m = JSON.parse(store?.getItem(MEMORY_KEY) ?? "null") as Partial<ScreenMemory> | null;
    if (!m || typeof m !== "object") return {};
    return {
      ...(Array.isArray(m.contas) && m.contas.every((c) => typeof c === "string") ? { contas: m.contas } : {}),
      ...(isCampaignPeriod(m.periodo) ? { periodo: m.periodo } : {}),
      ...(m.aba === "campaign" || m.aba === "adset" || m.aba === "ad" ? { aba: m.aba } : {}),
      ...(statusOf(m.status) ? { status: statusOf(m.status)! } : {}),
    };
  } catch { return {}; }
}
export function saveMemory(store: Pick<Storage, "setItem"> | null, m: ScreenMemory) {
  try { store?.setItem(MEMORY_KEY, JSON.stringify(m)); } catch { /* quota/private mode: ignore */ }
}

// ---------- bid (the reference's text when not editable) ----------
const BID_STRATEGY_LABELS: Record<string, string> = {
  LOWEST_COST_WITHOUT_CAP: "Volume mais alto", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", LOWEST_COST_WITH_MIN_ROAS: "Meta de ROAS",
};
export const bidLabel = (strategy: string | undefined): string => (strategy ? BID_STRATEGY_LABELS[strategy] ?? "Outra" : "");
