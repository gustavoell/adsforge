// Regras puras da tela de Campanhas: período, status de veiculação, métricas, filtros e visões salvas (tests/campanhas.test.ts)
export type Linha = { status: string; effective: string; name: string; id: string; spend: number; impressions: number; accountName?: string };

// períodos da referência: rótulo do botão rápido, texto do gatilho e date_preset da Meta
export const PERIODOS = {
  today: { rapido: "hoje", gatilho: "hoje", preset: "today" },
  yesterday: { rapido: "Ontem", gatilho: "Ontem", preset: "yesterday" },
  "7d": { rapido: "7 dias", gatilho: "Últimos 7 dias", preset: "last_7d" },
  "30d": { rapido: "30 dias", gatilho: "Últimos 30 dias", preset: "last_30d" },
  "90d": { rapido: "90 dias", gatilho: "Últimos 90 dias", preset: "last_90d" },
  lifetime: { rapido: "Todo período", gatilho: "Todo período", preset: "maximum" },
} as const;
export type Periodo = keyof typeof PERIODOS;
export const PERIODO_PADRAO: Periodo = "today";
export const ehPeriodo = (p: unknown): p is Periodo => typeof p === "string" && p in PERIODOS;

// baldes de Veiculação da referência, na ordem do filtro de status
export const BALDES = [
  { id: "drafts", label: "Rascunho", dica: "Item ainda não foi publicado no Facebook", ponto: "border-success bg-transparent" },
  { id: "pending", label: "Pendente", dica: "Em análise pelo Facebook. Pode levar até 24 horas", ponto: "border-muted-foreground/60 bg-transparent" },
  { id: "active", label: "Ativa", dica: "Veiculando normalmente e recebendo impressões", ponto: "border-success bg-success" },
  { id: "inactive", label: "Inativa", dica: "Pausada porque a campanha ou o conjunto pai está pausado", ponto: "border-muted-foreground/40 bg-muted-foreground/40" },
  { id: "notDelivering", label: "Não veiculando", dica: "Existem problemas impedindo a veiculação. Verifique o Gerenciador de Anúncios", ponto: "border-muted-foreground/60 bg-muted-foreground/60" },
  { id: "deleted", label: "Excluída", dica: "Item foi excluído e não pode mais ser reativado", ponto: "border-muted-foreground/80 bg-muted-foreground/80" },
  { id: "completed", label: "Concluída", dica: "Encerrada ou arquivada. Não veicula mais", ponto: "border-muted-foreground/60 bg-muted-foreground/60" },
  { id: "off", label: "Desativada", dica: "Pausada manualmente. Use o toggle para reativar", ponto: "border-muted-foreground/60 bg-transparent" },
] as const;
export type Balde = (typeof BALDES)[number]["id"];
export const TODOS_BALDES: Balde[] = BALDES.map((b) => b.id);

export function balde(effective: string): Balde {
  switch ((effective ?? "").toUpperCase()) {
    case "ACTIVE": return "active";
    case "DELETED": return "deleted";
    case "ARCHIVED": return "completed";
    case "IN_PROCESS": case "PENDING_REVIEW": case "PREAPPROVED": return "pending";
    case "WITH_ISSUES": case "DISAPPROVED": case "PENDING_BILLING_INFO": return "notDelivering";
    case "CAMPAIGN_PAUSED": case "ADSET_PAUSED": return "inactive";
    default: return "off"; // PAUSED e desconhecidos, como na referência
  }
}

// texto do gatilho do filtro de status
export const rotuloStatus = (s: Balde[]): string =>
  s.length === BALDES.length ? "Todos os Status" : !s.length ? "Nenhum status" : s.length === 1 ? BALDES.find((b) => b.id === s[0])!.label : `${s.length} status`;

// ---------- métricas (mesmos action_types da referência) ----------
type Acoes = { action_type: string; value: string }[] | undefined;
export const ACOES = {
  pageView: ["landing_page_view"],
  viewContent: ["omni_view_content", "offsite_conversion.fb_pixel_view_content", "view_content"],
  addToCart: ["omni_add_to_cart", "offsite_conversion.fb_pixel_add_to_cart", "add_to_cart"],
  checkout: ["omni_initiated_checkout", "offsite_conversion.fb_pixel_initiate_checkout", "initiate_checkout"],
  paymentInfo: ["omni_add_payment_info", "offsite_conversion.fb_pixel_add_payment_info", "add_payment_info"],
  purchase: ["omni_purchase", "offsite_conversion.fb_pixel_purchase", "purchase"],
  lead: ["lead", "offsite_conversion.fb_pixel_lead"],
} as const;
export type Acao = keyof typeof ACOES;

// primeiro tipo presente vence (não soma: omni_* já agrega pixel + app)
export function acao(l: Acoes, tipos: readonly string[]): number {
  for (const t of tipos) {
    const a = l?.find((x) => x.action_type === t);
    if (a) return Number(a.value) || 0;
  }
  return 0;
}

// ROAS e valor de vendas: purchase_roas da Meta quando vier; senão valor de compra / gasto
export function roasEValor(spend: number, purchaseRoas: Acoes, actionValues: Acoes): { roas: number; valor: number } {
  const r = acao(purchaseRoas, ACOES.purchase);
  if (r > 0) return { roas: r, valor: r * spend };
  const valor = acao(actionValues, ACOES.purchase);
  return { roas: spend > 0 && valor > 0 ? valor / spend : 0, valor };
}

// ---------- visões e filtros ----------
export const VISOES = [
  { id: "todas", label: "Todas" },
  { id: "gastando", label: "Gastando" },
  { id: "sem_entrega", label: "Sem entrega" },
  { id: "reprovados", label: "Reprovados" },
] as const;
export type VisaoId = (typeof VISOES)[number]["id"];

export function naVisao(r: Linha, v: VisaoId): boolean {
  if (v === "gastando") return r.spend > 0;
  if (v === "sem_entrega") return r.effective === "ACTIVE" && r.impressions === 0;
  if (v === "reprovados") return r.effective === "DISAPPROVED";
  return true;
}

export const contagens = (rows: Linha[]): Record<VisaoId, number> =>
  Object.fromEntries(VISOES.map((v) => [v.id, rows.filter((r) => naVisao(r, v.id)).length])) as Record<VisaoId, number>;

export type Filtros = { status: Balde[]; reprovados: boolean; q: string; visao: VisaoId; periodo: string; contas: string[] };
export const FILTROS_PADRAO: Filtros = { status: TODOS_BALDES, reprovados: false, q: "", visao: "todas", periodo: PERIODO_PADRAO, contas: [] };

export function filtrar<T extends Linha>(rows: T[], f: Pick<Filtros, "status" | "reprovados" | "q" | "visao">): T[] {
  const t = f.q.trim().toLowerCase();
  return rows.filter((r) =>
    naVisao(r, f.visao) &&
    f.status.includes(balde(r.effective)) &&
    (!f.reprovados || r.effective === "DISAPPROVED") &&
    (!t || r.name.toLowerCase().includes(t) || r.id.includes(t) || !!r.accountName?.toLowerCase().includes(t)));
}

// visões salvas antes do filtro por baldes guardavam "todos" | "ativas" | "pausadas"
const LEGADO: Record<string, Balde[]> = { todos: TODOS_BALDES, ativas: ["active"], pausadas: ["off"] };
const statusDe = (v: unknown): Balde[] | null =>
  typeof v === "string" ? LEGADO[v] ?? null : Array.isArray(v) && v.every((x) => TODOS_BALDES.includes(x)) ? v : null;

// ---------- visões salvas (localStorage) ----------
export type VisaoSalva = { name: string; filtros: Filtros };
type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "adsforge:visoes-campanhas";
const MAX_SALVAS = 12;

const valido = (v: unknown): v is VisaoSalva => {
  const f = (v as VisaoSalva | null)?.filtros;
  return !!v && typeof (v as VisaoSalva).name === "string" && !!f && !!statusDe(f.status) &&
    typeof f.reprovados === "boolean" && typeof f.q === "string" && VISOES.some((x) => x.id === f.visao) &&
    typeof f.periodo === "string" && Array.isArray(f.contas) && f.contas.every((c) => typeof c === "string");
};

export function loadVisoes(store: Store | null): VisaoSalva[] {
  try {
    const l = JSON.parse(store?.getItem(KEY) ?? "null");
    return Array.isArray(l) ? l.filter(valido).slice(0, MAX_SALVAS).map((v) => ({ ...v, filtros: { ...v.filtros, status: statusDe(v.filtros.status)! } })) : [];
  } catch { return []; }
}

// mesmo nome substitui a visão antiga; passou do limite, descarta a mais antiga
export function saveVisao(store: Store | null, name: string, filtros: Filtros): VisaoSalva[] {
  const n = name.trim().slice(0, 40);
  if (!n) return loadVisoes(store);
  const next = [...loadVisoes(store).filter((v) => v.name !== n), { name: n, filtros }].slice(-MAX_SALVAS);
  try { store?.setItem(KEY, JSON.stringify(next)); } catch { /* cota/privado: ignora */ }
  return next;
}

// ---------- memória da tela (contas, período, aba, status), como a referência guarda entre visitas ----------
export type Memoria = { contas: string[]; periodo: Periodo; aba: "campaign" | "adset" | "ad"; status: Balde[] };
const MEM = "adsforge:campanhas";
export function lerMemoria(store: Pick<Storage, "getItem"> | null): Partial<Memoria> {
  try {
    const m = JSON.parse(store?.getItem(MEM) ?? "null") as Partial<Memoria> | null;
    if (!m || typeof m !== "object") return {};
    return {
      ...(Array.isArray(m.contas) && m.contas.every((c) => typeof c === "string") ? { contas: m.contas } : {}),
      ...(ehPeriodo(m.periodo) ? { periodo: m.periodo } : {}),
      ...(m.aba === "campaign" || m.aba === "adset" || m.aba === "ad" ? { aba: m.aba } : {}),
      ...(statusDe(m.status) ? { status: statusDe(m.status)! } : {}),
    };
  } catch { return {}; }
}
export function salvarMemoria(store: Pick<Storage, "setItem"> | null, m: Memoria) {
  try { store?.setItem(MEM, JSON.stringify(m)); } catch { /* cota/privado: ignora */ }
}

// ---------- lance (texto da referência quando não editável) ----------
const LANCE: Record<string, string> = {
  LOWEST_COST_WITHOUT_CAP: "Volume mais alto", COST_CAP: "Meta de custo por resultado", LOWEST_COST_WITH_BID_CAP: "Limite de lance (bid cap)", LOWEST_COST_WITH_MIN_ROAS: "Meta de ROAS",
};
export const lanceLabel = (strategy: string | undefined): string => (strategy ? LANCE[strategy] ?? "Outra" : "");
