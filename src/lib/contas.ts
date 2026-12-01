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
