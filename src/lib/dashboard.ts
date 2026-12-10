// Pure Dashboard rules (tests/dashboard.test.ts). Dates always in the São Paulo time zone.
const TZ = "America/Sao_Paulo";

// yyyy-mm-dd of the day in São Paulo
export const spDay = (d: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export const firstName = (name: string | null | undefined): string => (name ?? "").trim().split(/\s+/)[0] || "";

// "domingo, 22 de novembro de 2026"
export const longDate = (d: Date): string =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);

export type DayCount = { iso: string; campanhas: number; anuncios: number };

// daily series of the last `days` days (including today), with the day as yyyy-mm-dd; days without records count as 0
export function dailyCounts(rows: { day: string; level: string; n: number | string }[], days: number, now: Date = new Date()): DayCount[] {
  const today = new Date(`${spDay(now)}T12:00:00Z`);
  return Array.from({ length: days }, (_, k) => {
    const iso = new Date(today.getTime() - (days - 1 - k) * 86_400_000).toISOString().slice(0, 10);
    const sum = (level: string) => rows.filter((r) => r.day === iso && r.level === level).reduce((s, r) => s + Number(r.n), 0);
    return { iso, campanhas: sum("campaign"), anuncios: sum("ad") };
  });
}

type Account = { status: string | null; payment_state: string | null; archived: boolean };
// live account that is disabled/irregular or has no verified payment method
export const accountsWithIssues = (accounts: Account[]): number => accounts.filter((c) => !c.archived && (c.status !== "ativa" || !c.payment_state?.trim())).length;

// as in the reference: up to 3 alerts aggregated by type, each with its count
export type Alert = { k: string; t: string; href: string; tone: "erro" | "aviso" };
export function buildAlerts(connections: { status: string }[], accounts: Account[], failedJobs24h: number): Alert[] {
  const profiles = connections.filter((c) => c.status !== "ok").length;
  const badAccounts = accountsWithIssues(accounts);
  const out: Alert[] = [];
  if (profiles) out.push({ k: "perfis", t: profiles === 1 ? "1 perfil vencido" : `${profiles} perfis vencidos`, href: "/conexoes", tone: "aviso" });
  if (badAccounts) out.push({ k: "contas", t: badAccounts === 1 ? "1 conta com problema" : `${badAccounts} contas com problemas de pagamento`, href: "/contas", tone: "erro" });
  if (failedJobs24h) out.push({ k: "lotes", t: failedJobs24h === 1 ? "1 lote com falha" : `${failedJobs24h} lotes com falhas nas últimas 24h`, href: "/fila", tone: "aviso" });
  return out;
}
