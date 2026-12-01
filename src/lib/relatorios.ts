// Regras puras da tela Relatórios (tests/relatorios.test.ts). Datas em yyyy-mm-dd no fuso de São Paulo.
import { z } from "zod";
import { diaSP } from "@/lib/dashboard";
import { agregar, type InsRow } from "@/lib/metricas";

export type TipoId = "mensal" | "semanal" | "campanha" | "personalizado";
export type StatusId = "processando" | "pronto" | "erro";

// classes escritas por extenso para o Tailwind achar
export const TIPOS: Record<TipoId, { rotulo: string; titulo: string; selo: string }> = {
  mensal: { rotulo: "Mensal", titulo: "Relatório Mensal", selo: "bg-[#38bdf8]/10 text-[#38bdf8] border-[#38bdf8]/20" },
  semanal: { rotulo: "Semanal", titulo: "Relatório Semanal", selo: "bg-success/10 text-success border-success/20" },
  campanha: { rotulo: "Campanha", titulo: "Relatório de Campanha", selo: "bg-purple-500/10 text-purple-600 border-purple-500/20" },
  personalizado: { rotulo: "Personalizado", titulo: "Relatório Personalizado", selo: "bg-warning/10 text-warning border-warning/20" },
};
export const STATUS: Record<StatusId, { rotulo: string; selo: string }> = {
  processando: { rotulo: "Processando", selo: "bg-warning/10 text-warning border-warning/20" },
  pronto: { rotulo: "Pronto", selo: "bg-success/10 text-success border-success/20" },
  erro: { rotulo: "Erro", selo: "bg-destructive/10 text-destructive border-destructive/20" },
};

export type MetricaId = "gasto" | "impressoes" | "alcance" | "cliques" | "ctr" | "cpc" | "cpm" | "resultados" | "custo_resultado" | "campanhas" | "anuncios" | "falhas";
export const METRICAS: { id: MetricaId; rotulo: string; formato: "money" | "int" | "pct"; origem: "meta" | "adsforge" }[] = [
  { id: "gasto", rotulo: "Gasto", formato: "money", origem: "meta" },
  { id: "impressoes", rotulo: "Impressões", formato: "int", origem: "meta" },
  { id: "alcance", rotulo: "Alcance", formato: "int", origem: "meta" },
  { id: "cliques", rotulo: "Cliques", formato: "int", origem: "meta" },
  { id: "ctr", rotulo: "CTR", formato: "pct", origem: "meta" },
  { id: "cpc", rotulo: "CPC", formato: "money", origem: "meta" },
  { id: "cpm", rotulo: "CPM", formato: "money", origem: "meta" },
  { id: "resultados", rotulo: "Resultados", formato: "int", origem: "meta" },
  { id: "custo_resultado", rotulo: "Custo por resultado", formato: "money", origem: "meta" },
  { id: "campanhas", rotulo: "Campanhas criadas", formato: "int", origem: "adsforge" },
  { id: "anuncios", rotulo: "Anúncios criados", formato: "int", origem: "adsforge" },
  { id: "falhas", rotulo: "Falhas", formato: "int", origem: "adsforge" },
];
const IDS = METRICAS.map((m) => m.id) as [MetricaId, ...MetricaId[]];
export const MAX_CONTAS = 15;
export const MAX_DIAS = 92;

// ---- datas ----
const dia = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const somarDias = (iso: string, n: number) => new Date(dia(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const diasEntre = (desde: string, ate: string) => Math.round((dia(ate).getTime() - dia(desde).getTime()) / 86_400_000) + 1;

// mensal: dia 1 do mês até hoje; semanal: segunda a domingo da última semana completa
export function intervalo(tipo: "mensal" | "semanal", agora: Date): { desde: string; ate: string } {
  const hoje = diaSP(agora);
  if (tipo === "mensal") return { desde: `${hoje.slice(0, 8)}01`, ate: hoje };
  const segunda = somarDias(hoje, -((dia(hoje).getUTCDay() + 6) % 7));
  return { desde: somarDias(segunda, -7), ate: somarDias(segunda, -1) };
}

// semana ISO 8601: a semana é do ano da sua quinta-feira
export function semanaIso(iso: string): number {
  const quinta = somarDias(iso, 3 - ((dia(iso).getUTCDay() + 6) % 7));
  return Math.floor((dia(quinta).getTime() - dia(`${quinta.slice(0, 4)}-01-01`).getTime()) / 86_400_000 / 7) + 1;
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const rotuloPeriodo = (desde: string, ate: string) => `${ddmm(desde)} - ${ddmm(ate)}`;

export function nomePadrao(tipo: TipoId, desde: string, ate: string): string {
  if (tipo === "mensal") return `Relatório Mensal - ${MESES[+desde.slice(5, 7) - 1]} ${desde.slice(0, 4)}`;
  if (tipo === "semanal") return `Relatório Semanal - Semana ${semanaIso(desde)}`;
  return `${TIPOS[tipo].titulo} - ${ddmm(desde)} a ${ddmm(ate)}`;
}

export const disponiveis = (n: number) => (n === 1 ? "1 relatório disponível" : `${n} relatórios disponíveis`);

// "processando" parado há mais de 10 min = a geração caiu no meio
export const statusEfetivo = (status: StatusId, criadoEm: string, agora: Date): StatusId =>
  status === "processando" && agora.getTime() - new Date(criadoEm).getTime() > 10 * 60_000 ? "erro" : status;

// ---- parâmetros ----
const DATA = /^\d{4}-\d{2}-\d{2}$/;
// mensal/semanal: período e métricas vêm da regra, não do navegador
export function parametrosSchema(agora: Date) {
  const hoje = diaSP(agora);
  return z.object({
    tipo: z.enum(["mensal", "semanal", "personalizado"], { error: "Tipo de relatório inválido." }),
    desde: z.string().regex(DATA, "Data inicial inválida.").optional(),
    ate: z.string().regex(DATA, "Data final inválida.").optional(),
    contas: z.array(z.uuid({ error: "Conta inválida." }), { error: "Escolha ao menos uma conta." }).min(1, "Escolha ao menos uma conta.").max(MAX_CONTAS, `Escolha até ${MAX_CONTAS} contas.`),
    metricas: z.array(z.enum(IDS, { error: "Métrica inválida." })).optional(),
    nome: z.string().trim().max(120, "Nome com mais de 120 caracteres.").optional(),
  }).transform((p) => {
    const per = p.tipo === "personalizado" ? { desde: p.desde ?? "", ate: p.ate ?? "" } : intervalo(p.tipo, agora);
    const metricas = p.tipo === "personalizado" ? IDS.filter((m) => p.metricas?.includes(m)) : [...IDS];
    return { tipo: p.tipo as TipoId, ...per, contas: [...new Set(p.contas)], metricas, nome: p.nome || nomePadrao(p.tipo, per.desde, per.ate) };
  }).superRefine((p, ctx) => {
    const erro = (message: string) => ctx.addIssue({ code: "custom", message });
    if (!DATA.test(p.desde) || !DATA.test(p.ate) || Number.isNaN(dia(p.desde).getTime()) || Number.isNaN(dia(p.ate).getTime())) return erro("Escolha as datas De e Até.");
    if (p.desde > p.ate) return erro("A data De precisa ser antes da data Até.");
    if (p.ate > hoje) return erro("A data Até não pode ser no futuro.");
    if (diasEntre(p.desde, p.ate) > MAX_DIAS) return erro(`O período pode ter no máximo ${MAX_DIAS} dias.`);
    if (!p.metricas.length) erro("Escolha ao menos uma métrica.");
  });
}
export type Parametros = z.output<ReturnType<typeof parametrosSchema>>;
export const primeiroErro = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos.";

// ---- dados ----
export type Totais = { gasto: number; impressoes: number; alcance: number; cliques: number; resultados: number | null; campanhas: number; anuncios: number; falhas: number };
export type ContaRel = Totais & { id: string; nome: string; moeda: string };
export type DadosRel = { contas: ContaRel[]; dias: { moeda: string; days: { day: string; spend: number }[] }[]; lotes: number; producao: Producao; avisos: string[] };
export type Producao = { campanhas: number; anuncios: number; falhas: number };

// linha de totais da conta (sem time_increment) + produção do AdsForge; resultado pela mesma regra de agregar()
export function contaDeInsights(c: { id: string; nome: string; moeda: string }, total: (InsRow & { reach?: string }) | undefined, prod: Producao): ContaRel {
  const b = agregar([{ currency: c.moeda, rows: total ? [total] : [] }])[0];
  return { ...c, gasto: b.spend, impressoes: b.impressions, alcance: Number(total?.reach) || 0, cliques: b.clicks, resultados: b.results, ...prod };
}

// itens publicados do AdsForge (status done/failed) por conta, e lotes distintos
export function contarProducao(itens: { job_id: string; ad_account_id: string; level: string; status: string }[]) {
  const porConta = new Map<string, Producao>();
  for (const i of itens) {
    const p = porConta.get(i.ad_account_id) ?? { campanhas: 0, anuncios: 0, falhas: 0 };
    if (i.level === "campaign" && i.status === "done") p.campanhas++;
    else if (i.level === "ad" && i.status === "done") p.anuncios++;
    else if (i.level === "ad" && i.status === "failed") p.falhas++;
    porConta.set(i.ad_account_id, p);
  }
  const producao = { campanhas: 0, anuncios: 0, falhas: 0 };
  for (const p of porConta.values()) { producao.campanhas += p.campanhas; producao.anuncios += p.anuncios; producao.falhas += p.falhas; }
  return { porConta, producao, lotes: new Set(itens.map((i) => i.job_id)).size };
}

// soma por moeda (nunca mistura moedas); resultados = null só se nenhuma conta teve resultado
export function totaisPorMoeda(contas: ContaRel[]): { moeda: string; contas: number; totais: Totais }[] {
  const por = new Map<string, { contas: number; totais: Totais }>();
  for (const c of contas) {
    const b = por.get(c.moeda) ?? { contas: 0, totais: { gasto: 0, impressoes: 0, alcance: 0, cliques: 0, resultados: null, campanhas: 0, anuncios: 0, falhas: 0 } };
    const t = b.totais;
    b.contas++;
    t.gasto += c.gasto; t.impressoes += c.impressoes; t.alcance += c.alcance; t.cliques += c.cliques;
    t.campanhas += c.campanhas; t.anuncios += c.anuncios; t.falhas += c.falhas;
    if (c.resultados != null) t.resultados = (t.resultados ?? 0) + c.resultados;
    por.set(c.moeda, b);
  }
  return [...por].sort(([a], [b]) => a.localeCompare(b)).map(([moeda, b]) => ({ moeda, ...b }));
}

export function valor(id: MetricaId, t: Totais): number | null {
  switch (id) {
    case "gasto": return t.gasto;
    case "impressoes": return t.impressoes;
    case "alcance": return t.alcance;
    case "cliques": return t.cliques;
    case "ctr": return t.impressoes ? (t.cliques / t.impressoes) * 100 : null;
    case "cpc": return t.cliques ? t.gasto / t.cliques : null;
    case "cpm": return t.impressoes ? (t.gasto / t.impressoes) * 1000 : null;
    case "resultados": return t.resultados;
    case "custo_resultado": return t.resultados ? t.gasto / t.resultados : null;
    default: return t[id];
  }
}

const meta = (id: MetricaId) => METRICAS.find((m) => m.id === id)!;
export function formatar(id: MetricaId, v: number | null, moeda: string): string {
  if (v == null) return "—";
  const f = meta(id).formato;
  if (f === "pct") return `${v.toFixed(2).replace(".", ",")}%`;
  if (f === "int") return new Intl.NumberFormat("pt-BR").format(v);
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: moeda }).format(v); } catch { return `${v.toFixed(2)} ${moeda}`; }
}

// planilha: Conta;Moeda;<métricas>, uma linha por conta e uma "Total <moeda>" por moeda (número com vírgula, sem símbolo);
// no fim, o bloco "No AdsForge" da tela (Lotes + métricas do AdsForge marcadas), que vale mesmo se a Meta falhar
export function linhasCsv(dados: Pick<DadosRel, "contas" | "lotes" | "producao">, metricas: MetricaId[]): (string | number)[][] {
  const num = (id: MetricaId, t: Totais) => {
    const v = valor(id, t);
    return v == null ? "" : meta(id).formato === "int" ? v : v.toFixed(2).replace(".", ",");
  };
  const ordem = METRICAS.filter((m) => metricas.includes(m.id));
  return [
    ["Conta", "Moeda", ...ordem.map((m) => m.rotulo)],
    ...dados.contas.map((c) => [c.nome, c.moeda, ...ordem.map((m) => num(m.id, c))]),
    ...totaisPorMoeda(dados.contas).map((g) => [`Total ${g.moeda}`, g.moeda, ...ordem.map((m) => num(m.id, g.totais))]),
    [],
    ["No AdsForge"],
    ["Lotes", dados.lotes],
    ...ordem.filter((m) => m.origem === "adsforge").map((m) => [m.rotulo, dados.producao[m.id as keyof Producao]]),
  ];
}

// Content-Disposition: nome ASCII de reserva + nome real em UTF-8 (cabeçalho não aceita qualquer caractere)
export function disposicao(nome: string): string {
  const limpo = nome.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").replace(/\s+/g, " ").trim() || "relatorio";
  const ascii = limpo.normalize("NFD").replace(/[^\x20-\x7e]/g, "").trim() || "relatorio";
  return `attachment; filename="${ascii}.csv"; filename*=UTF-8''${encodeURIComponent(`${limpo}.csv`)}`;
}

// prévia ao vivo (/relatorios/ver): parâmetros na URL, validados de novo pelo parametrosSchema
export const paraQuery = (p: Parametros) =>
  new URLSearchParams({ tipo: p.tipo, desde: p.desde, ate: p.ate, contas: p.contas.join(","), metricas: p.metricas.join(","), nome: p.nome }).toString();
export function deQuery(sp: Record<string, string | string[] | undefined>) {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const lista = (k: string) => (s(k) ?? "").split(",").filter(Boolean);
  return { tipo: s("tipo"), desde: s("desde"), ate: s("ate"), contas: lista("contas"), metricas: lista("metricas"), nome: s("nome") };
}
