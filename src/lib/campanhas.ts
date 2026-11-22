// Regras puras da tela de Campanhas: visões, filtros e visões salvas (tests/campanhas.test.ts)
export type Linha = { status: string; effective: string; name: string; id: string; spend: number; impressions: number };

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

export type Filtros = { status: "todos" | "ativas" | "pausadas"; reprovados: boolean; q: string; visao: VisaoId; periodo: string; contas: string[] };
export const FILTROS_PADRAO: Filtros = { status: "todos", reprovados: false, q: "", visao: "todas", periodo: "7d", contas: [] };

export function filtrar<T extends Linha>(rows: T[], f: Pick<Filtros, "status" | "reprovados" | "q" | "visao">): T[] {
  const t = f.q.trim().toLowerCase();
  return rows.filter((r) =>
    naVisao(r, f.visao) &&
    (f.status === "todos" || (f.status === "ativas" ? r.status === "ACTIVE" : r.status === "PAUSED")) &&
    (!f.reprovados || r.effective === "DISAPPROVED") &&
    (!t || r.name.toLowerCase().includes(t) || r.id.includes(t)));
}

// ---------- visões salvas (localStorage) ----------
export type VisaoSalva = { name: string; filtros: Filtros };
type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "adsforge:visoes-campanhas";
const MAX_SALVAS = 12;

const valido = (v: unknown): v is VisaoSalva => {
  const f = (v as VisaoSalva | null)?.filtros;
  return !!v && typeof (v as VisaoSalva).name === "string" && !!f && ["todos", "ativas", "pausadas"].includes(f.status) &&
    typeof f.reprovados === "boolean" && typeof f.q === "string" && VISOES.some((x) => x.id === f.visao) &&
    typeof f.periodo === "string" && Array.isArray(f.contas) && f.contas.every((c) => typeof c === "string");
};

export function loadVisoes(store: Store | null): VisaoSalva[] {
  try {
    const l = JSON.parse(store?.getItem(KEY) ?? "null");
    return Array.isArray(l) ? l.filter(valido).slice(0, MAX_SALVAS) : [];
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

const LANCE: Record<string, string> = {
  LOWEST_COST_WITHOUT_CAP: "Volume mais alto", COST_CAP: "Meta de custo", LOWEST_COST_WITH_BID_CAP: "Limite de lance", LOWEST_COST_WITH_MIN_ROAS: "Meta de ROAS",
};
export const lanceLabel = (strategy: string | undefined): string => (strategy ? LANCE[strategy] ?? "Outra" : "");
