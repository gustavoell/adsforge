// Regras puras do Dashboard (tests/dashboard.test.ts). Datas sempre no fuso de São Paulo.
const TZ = "America/Sao_Paulo";

// yyyy-mm-dd do dia em São Paulo
export const diaSP = (d: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export const primeiroNome = (nome: string | null | undefined): string => (nome ?? "").trim().split(/\s+/)[0] || "";

// "domingo, 22 de novembro de 2026"
export const dataPorExtenso = (d: Date): string =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);

export type Dia = { dia: string; campanhas: number; anuncios: number };

// série diária dos últimos `days` dias (inclui hoje); rótulo dd/mm; dias sem registro valem 0
export function serieDiaria(rows: { day: string; level: string; n: number | string }[], days: number, now: Date = new Date()): Dia[] {
  const hoje = new Date(`${diaSP(now)}T12:00:00Z`);
  return Array.from({ length: days }, (_, k) => {
    const iso = new Date(hoje.getTime() - (days - 1 - k) * 86_400_000).toISOString().slice(0, 10);
    const soma = (level: string) => rows.filter((r) => r.day === iso && r.level === level).reduce((s, r) => s + Number(r.n), 0);
    return { dia: `${iso.slice(8)}/${iso.slice(5, 7)}`, campanhas: soma("campaign"), anuncios: soma("ad") };
  });
}

export type Alerta = { k: string; t: string; href: string };
export function montarAlertas(
  conexoes: { id: string; name: string; status: string; last_error: string | null }[],
  contas: { id: string; name: string; nickname: string | null; status: string | null; payment_state: string | null; archived: boolean }[],
): Alerta[] {
  return [
    ...conexoes.filter((c) => c.status !== "ok").map((c) => ({ k: `c${c.id}`, t: `Conexão “${c.name}” ${c.status === "expired" ? "vencida" : "com erro"}${c.last_error ? `: ${c.last_error}` : ""}`, href: "/conexoes" })),
    ...contas.filter((c) => !c.archived).flatMap((c) => {
      const nome = c.nickname || c.name;
      if (c.status !== "ativa") return [{ k: `a${c.id}`, t: `Conta “${nome}”: ${!c.status || /^\d+$/.test(c.status) ? "situação irregular" : c.status}${c.payment_state ? ` (${c.payment_state})` : ""}`, href: "/contas" }];
      return c.payment_state?.trim() ? [] : [{ k: `p${c.id}`, t: `Conta “${nome}” sem forma de pagamento verificada`, href: "/contas" }];
    }),
  ];
}
