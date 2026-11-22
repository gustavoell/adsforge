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

export const STATUS_TONE: Record<string, string> = {
  ativa: "bg-emerald-500/15 text-emerald-400",
  pendente: "bg-amber-500/15 text-amber-400",
  desativada: "bg-destructive/15 text-destructive",
  encerrada: "bg-destructive/15 text-destructive",
  sumiu: "bg-muted text-muted-foreground",
};

export const OWNERSHIP_LABEL = { propria: "Própria", cliente: "Cliente", indefinida: "Indefinida" } as const;
