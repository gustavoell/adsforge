import { httpUrl } from "@/lib/presets";
import { languagesConfigSchema } from "./languages";
import { LEAD_CTAS, planShape, POSICAO_VAZIA, unicoTexto, type BulkConfig } from "./schema";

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
// domínio de verdade, com ou sem http(s):// (como na referência, "www.site.com" vale); recusa espaço e esquema duplicado ("https://ttps://...")
const isUrl = (u?: string) => {
  if (!u || /\s/.test(u) || /^https?:\/\/[a-z]*:\/\//i.test(u)) return false;
  try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.includes("."); } catch { return false; }
};
export const URL_VAZIA = "URL de Destino obrigatória";
export const URL_ERRO = 'URL do site inválida. Verifique erros de digitação, como esquema duplicado (ex.: "https://ttps://...")';
export const urlIssue = (u?: string): string | null => (!u?.trim() ? URL_VAZIA : isUrl(u) ? null : URL_ERRO);

// agora como hora de parede "YYYY-MM-DDTHH:mm" no fuso (sem fuso, ou fuso inválido, = o do navegador)
export const agoraEm = (ms: number, timeZone?: string | null): string => {
  const f = (tz?: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(ms).replace(" ", "T");
  try { return f(timeZone ?? undefined); } catch { return f(); }
};
// minutos entre duas horas de parede "YYYY-MM-DDTHH:mm"
export const minutos = (de: string, ate: string) => (Date.parse(`${ate}:00Z`) - Date.parse(`${de}:00Z`)) / 60000;
export const MIN_DURACAO = 24 * 60;

// meta de desempenho x estratégia de lance (a Meta só combina VALUE com "Mais resultados" ou ROAS mínimo)
export function goalBidIssue(c: Draft): string | null {
  if (c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" && c.performanceGoal !== "VALUE") return "ROAS mínimo exige a meta \"Maximizar valor das conversões\".";
  if (c.performanceGoal === "VALUE" && c.bidStrategy && c.bidStrategy !== "LOWEST_COST_WITHOUT_CAP" && c.bidStrategy !== "LOWEST_COST_WITH_MIN_ROAS") return "\"Maximizar valor\" só aceita a estratégia \"Mais resultados\" ou ROAS mínimo.";
  return null;
}

const MAX_ADS_CAMPANHA = 250;

/**
 * Todas as pendências (pt-BR, na ordem da referência) que impedem o passo de avançar; [] = válido.
 * `agoras`: hora de parede atual no fuso de cada conta (fica de fora nos testes e na validação sem relógio).
 */
export function stepIssues(step: number, c: Draft, existingPending = false, agoras: string[] = []): string[] {
  const out: string[] = [];
  if (step === 0) return c.creatives?.length ? out : ["Selecione ao menos 1 criativo."];
  if (step === 1) {
    if (!c.accounts?.length) out.push("Selecione ao menos uma conta de anúncio");
    if (!c.existingCampaign && c.naming && !c.naming.campaign.trim()) out.push("Nome da campanha obrigatório");
    const lance = (c.bidStrategy === "COST_CAP" || c.bidStrategy === "LOWEST_COST_WITH_BID_CAP") ? !((c.bidAmount ?? 0) > 0)
      : c.bidStrategy === "LOWEST_COST_WITH_MIN_ROAS" ? !(c.roasGoal !== undefined && c.roasGoal >= 0.001 && c.roasGoal <= 1000) : false;
    if (lance) out.push("Defina o valor da estratégia de lance");
    if (c.specialAdCategories?.length && !c.specialAdCategoryCountry?.length) out.push("Escolha ao menos um país para a categoria especial.");
    if (existingPending) out.push("Escolha a campanha existente ou desative a opção.");
    if (c.existingCampaign && c.accounts && c.accounts.length !== 1) out.push("Campanha existente só funciona com uma conta.");
    if (c.existingCampaign && c.creativeLevel === "CAMPAIGN") out.push("Com campanha existente, escolha outro nível de criativo.");
    if (c.objective === "OUTCOME_APP_PROMOTION" && !(/^\d{1,25}$/.test(c.app?.applicationId?.trim() ?? "") && httpUrl.safeParse(c.app?.storeUrl).success)) out.push("Informe o ID do app (só números) e o link da loja.");
    if (c.catalog && !(c.catalog.id && c.catalog.productSetId)) out.push("Escolha o catálogo e o conjunto de produtos.");
    const g = goalBidIssue(c);
    if (g) out.push(g);
    const perCampaign = (c.creativeLevel ?? "AD") === "CAMPAIGN" ? c.campaignsPerCreative : c.campaignCount;
    if (![perCampaign, c.adSetsPerCampaign, c.adsPerCreative].every(okCount)) out.push("As quantidades devem ser números inteiros a partir de 1.");
    return out;
  }
  if (step === 2) {
    const geo = (c.targeting as { geo_locations?: Record<string, unknown> } | undefined)?.geo_locations;
    if (c.targeting && !Object.values(geo ?? {}).some((v) => Array.isArray(v) && v.length)) out.push("Selecione ao menos uma localização geográfica");
    const pp = (c.targeting as { publisher_platforms?: unknown } | undefined)?.publisher_platforms;
    if (Array.isArray(pp) && !pp.length) out.push(POSICAO_VAZIA); // posicionamento manual sem nada marcado
    if (!((c.budget?.amount ?? 0) > 0) && c.existingCampaign?.budgetMode !== "CBO") out.push("Orçamento obrigatório");
    // limites de gasto por conjunto só valem (e só vão para a Meta) em CBO
    const b = c.budget;
    if ((c.existingCampaign?.budgetMode ?? b?.mode) === "CBO" && b?.adsetSpendMin && b.adsetSpendMax && b.adsetSpendMin >= b.adsetSpendMax) out.push("O mínimo precisa ser menor que o máximo.");
    const sch = c.schedule;
    if (c.existingCampaign?.lifetime && !sch?.end) out.push("A campanha existente tem orçamento vitalício: informe a data de término.");
    else if (c.budget?.type === "lifetime" && !sch?.end) out.push("Orçamento vitalício exige data de término.");
    if (sch?.tz && [sch.start, sch.end].some((v) => v && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))) out.push("Data ou hora inválida no agendamento.");
    else {
      const inicio = sch?.start ?? (agoras.length ? agoras.reduce((a, b) => (a > b ? a : b)) : undefined);
      if (sch?.end && inicio && minutos(inicio, sch.end) < MIN_DURACAO) out.push("Agendamento inválido (mínimo 24 horas)");
      if (sch?.start && agoras.length && agoras.every((a) => a > sch.start!)) out.push("O horário de início já passou em todas as contas; escolha um horário futuro ou o dia seguinte");
    }
    if (sch?.hours?.blocks?.some((b) => b.endHour <= b.startHour)) out.push("O fim do horário de veiculação deve ser depois do início.");
    if (precisaPixel(c) && c.accounts?.some((a) => !a.pixelId)) out.push("Selecione o pixel de todas as contas.");
    const s = structureSummary(c, c.groups);
    if (s && s.campaigns && Math.ceil(s.ads / s.campaigns) > MAX_ADS_CAMPANHA) out.push(`${Math.ceil(s.ads / s.campaigns).toLocaleString("pt-BR")} anúncios por campanha • Excede limite de ${MAX_ADS_CAMPANHA}`);
    return out;
  }
  const form = leadForm(c);
  // app vai para a loja e o formulário abre dentro do Facebook: a URL de destino não é usada
  const u = form || c.objective === "OUTCOME_APP_PROMOTION" ? null : urlIssue(c.texts?.url);
  if (u) out.push(u);
  if (form && c.accounts?.some((a) => !a.leadFormId)) out.push("Selecione o formulário instantâneo de todas as contas");
  if (form && c.accounts?.some((a) => !!a.pagePoolId?.trim())) out.push("Com formulário instantâneo, selecione uma página única");
  if (form && c.texts && !(LEAD_CTAS as readonly string[]).includes(c.texts.cta)) out.push("Escolha um botão aceito no formulário instantâneo");
  if (c.accounts?.some((a) => !a.pageId?.trim() && !a.pagePoolId?.trim())) out.push("Selecione uma página do Facebook");
  if (c.accounts?.some((a) => a.url && !isUrl(a.url))) out.push("Há uma URL por conta inválida.");
  if (c.languages?.enabled && !unicoTexto(c)) {
    const lp = languagesConfigSchema.safeParse(c.languages);
    if (!lp.success) out.push(lp.error.issues[0]?.message ?? "Configuração de idiomas inválida.");
    if (!c.texts?.primaryTexts?.length) out.push("Idiomas: preencha o texto principal do idioma padrão.");
    if (!c.texts?.headlines?.length) out.push("Idiomas: preencha o título do idioma padrão.");
  }
  return out;
}

export const leadForm = (c: Draft) => c.objective === "OUTCOME_LEADS" && !!c.leadForm;
// pixel obrigatório: Vendas (sem catálogo) e Leads no site
export const precisaPixel = (c: Draft) => (c.objective === "OUTCOME_SALES" && !c.catalog) || (c.objective === "OUTCOME_LEADS" && !c.leadForm);

// primeira pendência do passo; null = válido
export const stepIssue = (step: number, c: Draft, existingPending = false, agoras: string[] = []): string | null => stepIssues(step, c, existingPending, agoras)[0] ?? null;

// "2 contas × 3 campanhas × 1 conjunto × 4 anúncios = 24 anúncios"; null se os números ainda não valem
export function structureSummary(c: Draft, groups?: string[][]): { campaigns: number; adsets: number; ads: number; line: string } | null {
  const level = c.creativeLevel ?? "AD";
  const n = c.accounts?.length ?? 0;
  if (!n || !(c.creatives?.length || c.catalog) || ![c.campaignCount, c.campaignsPerCreative, c.adSetsPerCampaign, c.adsPerCreative].every(okCount)) return null;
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

export const createLabel = (campaigns?: number) => (campaigns && campaigns > 1 ? `Criar ${campaigns} Campanhas` : "Criar Campanha");

// "há 7 horas", "agora": a mesma escolha de unidade do relativeTime (next-intl) da referência
const UNIDADES: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2628000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
export function relativo(ms: number, agora: number): string {
  const s = (ms - agora) / 1000;
  const [u, d] = UNIDADES.find(([, x]) => Math.abs(s) >= x) ?? ["second", 1];
  return new Intl.RelativeTimeFormat("pt-BR", { numeric: u === "second" ? "auto" : "always" }).format(Math.round(s / d), u);
}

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
