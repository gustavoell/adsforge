// regras puras da tela de Contas (tests/contas.test.ts)
type Acc = { amount_spent: number | null; currency: string | null };

// soma o gasto por moeda (unidades menores); contas sem valor não entram
export function spentByCurrency(rows: Acc[]): { currency: string; total: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) if (r.amount_spent != null) m.set(r.currency ?? "BRL", (m.get(r.currency ?? "BRL") ?? 0) + r.amount_spent);
  return [...m].map(([currency, total]) => ({ currency, total })).sort((a, b) => a.currency.localeCompare(b.currency));
}

// sem forma de pagamento cadastrada = alerta
// só vale para conta já sincronizada; sem sincronização o dado simplesmente não existe
export const noPayment = (paymentState: string | null, lastSyncAt: string | null) => !!lastSyncAt && !paymentState?.trim();

// status gravado pela sincronização → rótulo e cor (um por código da Meta, como na referência);
// "3"/"100" são valores antigos, de antes do mapa completo
const AMARELO = "bg-amber-500/15 text-amber-400";
const VERMELHO = "bg-destructive/15 text-destructive";
export const STATUS_CONTA: Record<string, { label: string; tone: string }> = {
  ativa: { label: "Ativa", tone: "bg-emerald-500/15 text-emerald-400" },
  desativada: { label: "Bloqueada", tone: VERMELHO },
  pendente: { label: "Pendente", tone: AMARELO },
  "em análise de risco": { label: "Em análise de risco", tone: AMARELO },
  "aguardando liquidação": { label: "Aguardando liquidação", tone: AMARELO },
  "em carência": { label: "Em carência", tone: AMARELO },
  "pendente fechamento": { label: "Pendente fechamento", tone: AMARELO },
  encerrada: { label: "Fechada", tone: VERMELHO },
  sumiu: { label: "Não atualizada", tone: "bg-muted text-muted-foreground" },
};
const LEGADO: Record<string, string> = { "3": "pendente", "100": "pendente fechamento" };
export const normStatus = (s: string | null) => (s && LEGADO[s]) || s;

// "UTC-3" a partir do fuso IANA (a referência mostra o deslocamento, não o nome)
export function utcOffsetLabel(tz: string | null, quando = new Date()): string | null {
  if (!tz) return null;
  try {
    const n = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(quando).find((x) => x.type === "timeZoneName")?.value;
    return n ? n.replace(/^GMT/, "UTC").replace(/^UTC$/, "UTC+0") : tz;
  } catch {
    return tz;
  }
}

export const OWNERSHIP_LABEL = { propria: "Própria", cliente: "Cliente", indefinida: "Indefinida" } as const;

export type StatusOperacionalKind = "testada" | "aquecida";
export const MAX_OPERATIONAL_NOTE = 280;

export type FiltroAquecimento = "" | "aquecidas" | "nao_aquecidas" | "testadas" | "nao_testadas" | "prontas";
export const FILTROS_AQUECIMENTO: [Exclude<FiltroAquecimento, "">, string][] = [
  ["aquecidas", "Aquecidas"],
  ["nao_aquecidas", "Não aquecidas"],
  ["testadas", "Testadas"],
  ["nao_testadas", "Não testadas"],
  ["prontas", "Testadas e aquecidas"],
];

export function matchesAquecimentoFilter(c: { testedAt: string | null; warmedAt: string | null }, filtro: FiltroAquecimento): boolean {
  switch (filtro) {
    case "": return true;
    case "aquecidas": return !!c.warmedAt;
    case "nao_aquecidas": return !c.warmedAt;
    case "testadas": return !!c.testedAt;
    case "nao_testadas": return !c.testedAt;
    case "prontas": return !!c.testedAt && !!c.warmedAt;
  }
}

export function normalizeOperationalNote(note: string | null | undefined): string | null {
  const t = note?.trim();
  return t ? t.slice(0, MAX_OPERATIONAL_NOTE) : null;
}

export function buildStatusPatch(kind: StatusOperacionalKind, active: boolean, note?: string | null, now = new Date().toISOString()) {
  const cleanNote = active ? normalizeOperationalNote(note) : null;
  const stamp = active ? now : null;
  return kind === "testada"
    ? { tested_at: stamp, tested_note: cleanNote }
    : { warmed_at: stamp, warmed_note: cleanNote };
}

export const CONTROLLED_TEST_OBJECTIVES = ["OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"] as const;
export type ControlledTestObjective = (typeof CONTROLLED_TEST_OBJECTIVES)[number];

/** Monta itens de campanha controlada sempre em PAUSED (nunca ACTIVE) para envio na fila com is_warmup_test = true. */
export function buildControlledTestPlan(
  jobId: string,
  accounts: { id: string; name: string }[],
  opts: { kind: StatusOperacionalKind; campaignName?: string; objective?: ControlledTestObjective; now?: Date; newId: () => string },
) {
  const objective: ControlledTestObjective = opts.objective ?? "OUTCOME_TRAFFIC";
  const prefixo = opts.kind === "aquecida" ? "[AQUECIMENTO]" : "[TESTE]";
  const dataLabel = (opts.now ?? new Date()).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const baseName = opts.campaignName?.trim().slice(0, 120) || `${prefixo} Validação técnica ${dataLabel}`;
  const items = accounts.map((acc, seq) => {
    const itemName = accounts.length > 1 ? `${baseName} · ${acc.name}`.slice(0, 350) : baseName;
    return {
      id: opts.newId(),
      job_id: jobId,
      ad_account_id: acc.id,
      level: "campaign" as const,
      parent_id: null,
      seq,
      name: itemName,
      payload: {
        name: itemName,
        objective,
        status: "PAUSED" as const,
        special_ad_categories: [] as string[],
        is_adset_budget_sharing_enabled: false,
      },
    };
  });
  return {
    jobName: baseName.slice(0, 120),
    config: { warmupTest: true, kind: opts.kind, objective, campaignCount: 1, activateOnPublish: false },
    items,
  };
}
