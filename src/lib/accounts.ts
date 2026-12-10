// pure rules for the Accounts screen (tests/contas.test.ts)
type Acc = { amount_spent: number | null; currency: string | null };

// sums spend per currency (minor units); accounts without a value are left out
export function spentByCurrency(rows: Acc[]): { currency: string; total: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) if (r.amount_spent != null) m.set(r.currency ?? "BRL", (m.get(r.currency ?? "BRL") ?? 0) + r.amount_spent);
  return [...m].map(([currency, total]) => ({ currency, total })).sort((a, b) => a.currency.localeCompare(b.currency));
}

// no registered payment method = alert
// only applies to an already synced account; without a sync the data simply doesn't exist
export const noPayment = (paymentState: string | null, lastSyncAt: string | null) => !!lastSyncAt && !paymentState?.trim();

// status saved by the sync → label and color (one per Meta code, as in the reference);
// "3"/"100" are old values, from before the complete map
const YELLOW = "bg-amber-500/15 text-amber-400";
const RED = "bg-destructive/15 text-destructive";
export const ACCOUNT_STATUS: Record<string, { label: string; tone: string }> = {
  ativa: { label: "Ativa", tone: "bg-emerald-500/15 text-emerald-400" },
  desativada: { label: "Bloqueada", tone: RED },
  pendente: { label: "Pendente", tone: YELLOW },
  "em análise de risco": { label: "Em análise de risco", tone: YELLOW },
  "aguardando liquidação": { label: "Aguardando liquidação", tone: YELLOW },
  "em carência": { label: "Em carência", tone: YELLOW },
  "pendente fechamento": { label: "Pendente fechamento", tone: YELLOW },
  encerrada: { label: "Fechada", tone: RED },
  sumiu: { label: "Não atualizada", tone: "bg-muted text-muted-foreground" },
};
const LEGACY_STATUS: Record<string, string> = { "3": "pendente", "100": "pendente fechamento" };
export const normStatus = (s: string | null) => (s && LEGACY_STATUS[s]) || s;

// "UTC-3" from the IANA time zone (the reference shows the offset, not the name)
export function utcOffsetLabel(tz: string | null, at = new Date()): string | null {
  if (!tz) return null;
  try {
    const n = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at).find((x) => x.type === "timeZoneName")?.value;
    return n ? n.replace(/^GMT/, "UTC").replace(/^UTC$/, "UTC+0") : tz;
  } catch {
    return tz;
  }
}

export const OWNERSHIP_LABEL = { propria: "Própria", cliente: "Cliente", indefinida: "Indefinida" } as const;

export type OperationalStatusKind = "testada" | "aquecida";
export const MAX_OPERATIONAL_NOTE = 280;

export type WarmupFilter = "" | "aquecidas" | "nao_aquecidas" | "testadas" | "nao_testadas" | "prontas";
export const WARMUP_FILTERS: [Exclude<WarmupFilter, "">, string][] = [
  ["aquecidas", "Aquecidas"],
  ["nao_aquecidas", "Não aquecidas"],
  ["testadas", "Testadas"],
  ["nao_testadas", "Não testadas"],
  ["prontas", "Testadas e aquecidas"],
];

export function matchesAccountWarmupFilter(c: { testedAt: string | null; warmedAt: string | null }, filter: WarmupFilter): boolean {
  switch (filter) {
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

export function buildStatusPatch(kind: OperationalStatusKind, active: boolean, note?: string | null, now = new Date().toISOString()) {
  const cleanNote = active ? normalizeOperationalNote(note) : null;
  const stamp = active ? now : null;
  return kind === "testada"
    ? { tested_at: stamp, tested_note: cleanNote }
    : { warmed_at: stamp, warmed_note: cleanNote };
}

export const CONTROLLED_TEST_OBJECTIVES = ["OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"] as const;
export type ControlledTestObjective = (typeof CONTROLLED_TEST_OBJECTIVES)[number];

/** Builds controlled campaign items always as PAUSED (never ACTIVE) to be queued with is_warmup_test = true. */
export function buildControlledTestPlan(
  jobId: string,
  accounts: { id: string; name: string }[],
  opts: { kind: OperationalStatusKind; campaignName?: string; objective?: ControlledTestObjective; now?: Date; newId: () => string },
) {
  const objective: ControlledTestObjective = opts.objective ?? "OUTCOME_TRAFFIC";
  const prefix = opts.kind === "aquecida" ? "[AQUECIMENTO]" : "[TESTE]";
  const dataLabel = (opts.now ?? new Date()).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const baseName = opts.campaignName?.trim().slice(0, 120) || `${prefix} Validação técnica ${dataLabel}`;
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
