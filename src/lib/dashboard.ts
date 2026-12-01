// Regras puras do Dashboard (tests/dashboard.test.ts). Datas sempre no fuso de São Paulo.
const TZ = "America/Sao_Paulo";

// yyyy-mm-dd do dia em São Paulo
export const diaSP = (d: Date): string => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export const primeiroNome = (nome: string | null | undefined): string => (nome ?? "").trim().split(/\s+/)[0] || "";

// "domingo, 22 de novembro de 2026"
export const dataPorExtenso = (d: Date): string =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);

export type Dia = { iso: string; campanhas: number; anuncios: number };

// série diária dos últimos `days` dias (inclui hoje), com o dia em yyyy-mm-dd; dias sem registro valem 0
export function serieDiaria(rows: { day: string; level: string; n: number | string }[], days: number, now: Date = new Date()): Dia[] {
  const hoje = new Date(`${diaSP(now)}T12:00:00Z`);
  return Array.from({ length: days }, (_, k) => {
    const iso = new Date(hoje.getTime() - (days - 1 - k) * 86_400_000).toISOString().slice(0, 10);
    const soma = (level: string) => rows.filter((r) => r.day === iso && r.level === level).reduce((s, r) => s + Number(r.n), 0);
    return { iso, campanhas: soma("campaign"), anuncios: soma("ad") };
  });
}

type Conta = { status: string | null; payment_state: string | null; archived: boolean };
// conta viva desativada/irregular ou sem forma de pagamento verificada
export const contasComProblema = (contas: Conta[]): number => contas.filter((c) => !c.archived && (c.status !== "ativa" || !c.payment_state?.trim())).length;

// como na referência: até 3 avisos agregados por tipo, cada um com a contagem
export type Alerta = { k: string; t: string; href: string; tom: "erro" | "aviso" };
export function montarAlertas(conexoes: { status: string }[], contas: Conta[], lotesComFalha24h: number): Alerta[] {
  const perfis = conexoes.filter((c) => c.status !== "ok").length;
  const ruins = contasComProblema(contas);
  const out: Alerta[] = [];
  if (perfis) out.push({ k: "perfis", t: perfis === 1 ? "1 perfil vencido" : `${perfis} perfis vencidos`, href: "/conexoes", tom: "aviso" });
  if (ruins) out.push({ k: "contas", t: ruins === 1 ? "1 conta com problema" : `${ruins} contas com problemas de pagamento`, href: "/contas", tom: "erro" });
  if (lotesComFalha24h) out.push({ k: "lotes", t: lotesComFalha24h === 1 ? "1 lote com falha" : `${lotesComFalha24h} lotes com falhas nas últimas 24h`, href: "/fila", tom: "aviso" });
  return out;
}
