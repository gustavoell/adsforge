import { DSA_MSG, planShape, targetsEU, type BulkConfig } from "./schema";

type Draft = Partial<BulkConfig>;
type Objective = BulkConfig["objective"];
type Bid = BulkConfig["bidStrategy"];

export const STEP_NAMES = ["Criativos", "Campanha", "Conjuntos", "Anúncios"] as const;
export const progressPct = (step: number) => Math.round(((step + 1) / STEP_NAMES.length) * 100);

export const BID_LABELS: Record<Bid, { label: string; hint: string }> = {
  LOWEST_COST_WITHOUT_CAP: { label: "Mais resultados", hint: "A Meta busca o maior volume pelo orçamento." },
  COST_CAP: { label: "Custo-alvo por resultado", hint: "Mantém o custo médio perto do valor informado." },
  LOWEST_COST_WITH_BID_CAP: { label: "Lance máximo", hint: "Nunca dá lances acima do valor informado." },
  LOWEST_COST_WITH_MIN_ROAS: { label: "ROAS mínimo", hint: "Só entrega se o retorno ficar acima da meta." },
};

// Reconhecimento: só volume; Cadastros: sem ROAS
export function bidOptions(objective: Objective): Bid[] {
  if (objective === "OUTCOME_AWARENESS") return ["LOWEST_COST_WITHOUT_CAP"];
  const all = Object.keys(BID_LABELS) as Bid[];
  return objective === "OUTCOME_SALES" ? all : all.filter((b) => b !== "LOWEST_COST_WITH_MIN_ROAS"); // ROAS mínimo só em Vendas (exige "Maximizar valor")
}
export const coerceBid = (objective: Objective, bid: Bid): Bid => (bidOptions(objective).includes(bid) ? bid : "LOWEST_COST_WITHOUT_CAP");

const okCount = (n?: number) => Number.isInteger(n) && (n as number) >= 1;
const isUrl = (u?: string) => /^https?:\/\/\S+$/.test(u ?? "");

// meta de desempenho x estratégia de lance (a Meta só combina VALUE com "Mais resultados" ou ROAS mínimo)
export function goalBidIssue(c: Draft): string | null {
  if (c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && c.performanceGoal !== "VALUE") return "ROAS mínimo exige a meta \"Maximizar valor das conversões\".";
  if (c.performanceGoal === "VALUE" && c.bidStrategy && c.bidStrategy !== "LOWEST_COST_WITHOUT_CAP" && c.bidStrategy !== "LOWEST_COST_WITH_MIN_ROAS") return "\"Maximizar valor\" só aceita a estratégia \"Mais resultados\" ou ROAS mínimo.";
  return null;
}

// motivo (pt-BR) pelo qual o passo não pode avançar; null = válido
export function stepIssue(step: number, c: Draft, existingPending = false): string | null {
  if (step === 0) return c.creatives?.length ? null : "Selecione ao menos 1 criativo.";
  if (step === 1) {
    if (!c.accounts?.length) return "Selecione ao menos 1 conta de anúncio.";
    if (c.specialAdCategories?.length && !c.specialAdCategoryCountry?.length) return "Escolha ao menos um país para a categoria especial.";
    if (existingPending) return "Escolha a campanha existente ou desative a opção.";
    if (c.existingCampaign && c.accounts.length !== 1) return "Campanha existente só funciona com uma conta.";
    if (c.existingCampaign && c.creativeLevel === "CAMPAIGN") return "Com campanha existente, escolha outro nível de criativo.";
    if ((c.bidStrategy === "COST_CAP" || c.bidStrategy === "LOWEST_COST_WITH_BID_CAP") && !((c.bidAmount ?? 0) > 0)) return "Informe o valor do lance.";
    if (c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && !((c.roasGoal ?? 0) > 0)) return "Informe a meta de ROAS.";
    const g = goalBidIssue(c);
    if (g) return g;
    const perCampaign = (c.creativeLevel ?? "AD") === "CAMPAIGN" ? c.campaignsPerCreative : c.campaignCount;
    if (![perCampaign, c.adSetsPerCampaign, c.adsPerCreative].every(okCount)) return "As quantidades devem ser números inteiros a partir de 1.";
    return null;
  }
  if (step === 2) {
    if (!((c.budget?.amount ?? 0) > 0) && c.existingCampaign?.budgetMode !== "CBO") return "Informe um orçamento maior que zero.";
    if (c.existingCampaign?.lifetime && !c.schedule?.end) return "A campanha existente tem orçamento total: informe a data de término.";
    if (c.budget?.type === "lifetime" && !c.schedule?.end) return "Orçamento total exige data de término.";
    if (c.schedule?.tz && [c.schedule.start, c.schedule.end].some((v) => v && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))) return "Data ou hora inválida no agendamento.";
    if (c.schedule?.start && c.schedule.end && c.schedule.end <= c.schedule.start) return "O término deve ser depois do início.";
    if (c.schedule?.hours && (c.budget?.type !== "lifetime" || !c.schedule.end)) return "Horários de veiculação exigem orçamento total e data de término.";
    if (c.schedule?.hours && c.schedule.hours.endHour <= c.schedule.hours.startHour) return "O fim do horário de veiculação deve ser depois do início.";
    if ((c.objective === "OUTCOME_SALES" || c.objective === "OUTCOME_LEADS") && c.accounts?.some((a) => !a.pixelId)) return "Selecione o pixel de todas as contas.";
    if (targetsEU(c.targeting) && !(c.dsa?.beneficiary.trim() && c.dsa.payor.trim())) return DSA_MSG;
    return null;
  }
  if (c.accounts?.some((a) => !a.pageId)) return "Selecione a página de todas as contas.";
  if (!isUrl(c.texts?.url)) return "Informe a URL de destino (http:// ou https://).";
  if (c.accounts?.some((a) => a.url && !isUrl(a.url))) return "Há uma URL por conta inválida.";
  return null;
}

// "2 contas × 3 campanhas × 1 conjunto × 4 anúncios = 24 anúncios"; null se os números ainda não valem
export function structureSummary(c: Draft, groups?: string[][]): { campaigns: number; adsets: number; ads: number; line: string } | null {
  const level = c.creativeLevel ?? "AD";
  const n = c.accounts?.length ?? 0;
  if (!n || !c.creatives?.length || ![c.campaignCount, c.campaignsPerCreative, c.adSetsPerCampaign, c.adsPerCreative].every(okCount)) return null;
  if (level === "GROUPS" && !groups?.length) return null;
  const shape = planShape({ ...c, groups: level === "GROUPS" ? groups : undefined } as BulkConfig);
  const campaigns = shape.length;
  const adsets = shape.reduce((s, x) => s + x.adsets.length, 0);
  const ads = shape.reduce((s, x) => s + x.adsets.reduce((t, a) => t + a.ads.length, 0), 0);
  const p = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
  const line = `${p(n, "conta", "contas")} × ${p(campaigns, "campanha", "campanhas")} por conta = ${p(n * campaigns, "campanha", "campanhas")} · ${p(n * adsets, "conjunto", "conjuntos")} · ${p(n * ads, "anúncio", "anúncios")}`;
  return { campaigns: n * campaigns, adsets: n * adsets, ads: n * ads, line };
}

// números do painel "Resumo" (por conta; totais de todas as contas); null enquanto a estrutura não vale
export function liveSummary(c: Draft, groups?: string[][]) {
  const t = structureSummary(c, groups);
  if (!t) return null;
  const n = c.accounts?.length ?? 1;
  const campaignsPerAccount = t.campaigns / n;
  const adsetsPerAccount = t.adsets / n;
  const mode = c.existingCampaign?.budgetMode ?? c.budget?.mode ?? "CBO";
  const amount = c.budget?.amount ?? 0;
  // existente + CBO: o orçamento já está na campanha da Meta
  const perCampaign = c.existingCampaign?.budgetMode === "CBO" ? null : mode === "CBO" ? amount : (amount * adsetsPerAccount) / campaignsPerAccount;
  return { adsets: adsetsPerAccount, adsPerAdset: t.adsets ? t.ads / t.adsets : 0, ads: t.ads / n, totalCampaigns: t.campaigns, totalAdsets: t.adsets, totalAds: t.ads, perCampaign };
}

export const createLabel = (campaigns?: number) => (campaigns && campaigns > 1 ? `Criar ${campaigns} campanhas` : "Criar campanha");

// "salvo agora" / "salvo há 3 min"
export function savedAgo(savedAt: number | null, now: number): string | null {
  if (savedAt === null) return null;
  const s = Math.max(0, Math.round((now - savedAt) / 1000));
  if (s < 10) return "salvo agora";
  if (s < 60) return `salvo há ${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `salvo há ${m} min` : `salvo há ${Math.floor(m / 60)} h`;
}

export function paginate<T>(items: T[], page: number, size: number): { rows: T[]; pages: number; page: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(0, page), pages - 1);
  return { rows: items.slice(p * size, (p + 1) * size), pages, page: p };
}

// "3,43 MB" / "820 KB" (decimal, vírgula pt-BR)
export function fmtBytes(n: number): string {
  const f = (v: number) => v.toFixed(v >= 100 ? 0 : 2).replace(".", ",");
  return n >= 1e9 ? `${f(n / 1e9)} GB` : n >= 1e6 ? `${f(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
}

// "Imagem · 1254×1254 · 3,43 MB"; omite o que não se sabe
export function mediaLine(m: { kind: "image" | "video"; width: number | null; height: number | null; sizeBytes: number | null }): string {
  return [m.kind === "video" ? "Vídeo" : "Imagem", m.width && m.height ? `${m.width}×${m.height}` : null, m.sizeBytes ? fmtBytes(m.sizeBytes) : null].filter(Boolean).join(" · ");
}

// símbolo curto da moeda ("R$", "$"); sem moeda cai em "$"
export function currencySymbol(code?: string | null): string {
  try {
    return code ? (new Intl.NumberFormat("pt-BR", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((x) => x.type === "currency")?.value ?? code) : "$";
  } catch { return code ?? "$"; }
}
