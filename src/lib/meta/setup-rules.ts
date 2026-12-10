// Pure rules for an account's "Verificar setup" and "Limpeza" (no network).

export type SetupState = "ok" | "aviso" | "erro";
export type SetupItem = { id: string; label: string; state: SetupState; detail: string; tip?: string };

export type SetupData = {
  account_status?: number;
  disable_reason?: number;
  funding_source_details?: { id?: string; display_string?: string } | null;
  currency?: string;
  timezone_name?: string;
  spend_cap?: string; // minor units; "0" or missing = no limit
  amount_spent?: string;
  pixels: number | null; // null = couldn't query
  pages: number;
};

const DISABLE_REASON: Record<number, string> = {
  1: "políticas de integridade de anúncios", 2: "revisão de propriedade intelectual", 3: "risco de pagamento",
  4: "conta encerrada pela Meta", 5: "revisão de anúncios", 6: "integridade do negócio", 7: "encerramento permanente",
  8: "conta de revenda sem uso", 9: "conta sem uso",
};

function statusItem(code: number | undefined, reason: number | undefined): SetupItem {
  const base = { id: "status", label: "Status da conta" };
  if (code === 1) return { ...base, state: "ok", detail: "Ativa" };
  if (code === 2) return { ...base, state: "erro", detail: `Bloqueada${reason && DISABLE_REASON[reason] ? ` (${DISABLE_REASON[reason]})` : ""}`, tip: "Peça revisão na Qualidade da Conta da Meta." };
  if (code === 3) return { ...base, state: "erro", detail: "Pendente", tip: "Quite o saldo devedor nas configurações de pagamento." };
  // one label per code, as in the reference
  if (code === 100) return { ...base, state: "erro", detail: "Pendente fechamento", tip: "Use outra conta de anúncio." };
  if (code === 101) return { ...base, state: "erro", detail: "Fechada", tip: "Use outra conta de anúncio." };
  if (code === 7) return { ...base, state: "aviso", detail: "Em análise de risco", tip: "Aguarde a Meta concluir a análise." };
  if (code === 8) return { ...base, state: "aviso", detail: "Aguardando liquidação", tip: "Aguarde a Meta concluir a liquidação." };
  if (code === 9) return { ...base, state: "aviso", detail: "Em carência", tip: "Quite o saldo antes do fim do período de carência." };
  return { ...base, state: "aviso", detail: code === undefined ? "Desconhecido" : `Código ${code}`, tip: "Confira a conta no Gerenciador." };
}

export function buildSetupChecklist(d: SetupData): SetupItem[] {
  const items: SetupItem[] = [statusItem(d.account_status, d.disable_reason)];

  const pay = d.funding_source_details?.display_string || d.funding_source_details?.id;
  items.push(pay
    ? { id: "pagamento", label: "Forma de pagamento", state: "ok", detail: d.funding_source_details?.display_string || "Cadastrada" }
    : { id: "pagamento", label: "Forma de pagamento", state: "erro", detail: "Nenhuma cadastrada", tip: "Adicione um cartão ou saldo antes de publicar." });

  items.push(d.currency && d.timezone_name
    ? { id: "moeda", label: "Moeda e fuso", state: "ok", detail: `${d.currency} • ${d.timezone_name}` }
    : { id: "moeda", label: "Moeda e fuso", state: "aviso", detail: "Não informados", tip: "Sincronize a conta ou confira no Gerenciador." });

  const cap = Number(d.spend_cap ?? 0), spent = Number(d.amount_spent ?? 0);
  if (!(cap > 0)) items.push({ id: "limite", label: "Limite de gasto", state: "ok", detail: "Sem limite definido" });
  else {
    const pct = Math.round((spent / cap) * 100);
    items.push(pct >= 100
      ? { id: "limite", label: "Limite de gasto", state: "erro", detail: `Limite atingido (${pct}%)`, tip: "Aumente ou remova o limite; os anúncios param de veicular." }
      : pct > 90
        ? { id: "limite", label: "Limite de gasto", state: "aviso", detail: `${pct}% do limite usado`, tip: "Aumente o limite antes que os anúncios parem." }
        : { id: "limite", label: "Limite de gasto", state: "ok", detail: `${pct}% do limite usado` });
  }

  items.push(d.pixels === null
    ? { id: "pixel", label: "Pixel", state: "aviso", detail: "Não foi possível consultar", tip: "O perfil pode não ter permissão de leitura de pixels." }
    : d.pixels > 0
      ? { id: "pixel", label: "Pixel", state: "ok", detail: `${d.pixels} ${d.pixels === 1 ? "pixel" : "pixels"}` }
      : { id: "pixel", label: "Pixel", state: "aviso", detail: "Nenhum pixel", tip: "Necessário para campanhas de vendas e cadastros." });

  items.push(d.pages > 0
    ? { id: "pagina", label: "Página", state: "ok", detail: `${d.pages} ${d.pages === 1 ? "página sincronizada" : "páginas sincronizadas"}` }
    : { id: "pagina", label: "Página", state: "erro", detail: "Nenhuma página no perfil da conta", tip: "Sincronize o perfil em Perfis Facebook ou dê acesso a uma página." });

  return items;
}

// summary stored on the account (Setup column): an error or warning needs attention, except when the only warning is something that couldn't be read
export type SetupSummary = "ok" | "atencao" | "indeterminado";
const isUnreadable = (i: SetupItem) => (i.id === "pixel" && i.detail === "Não foi possível consultar") || (i.id === "status" && i.detail === "Desconhecido");
export function summarizeSetup(items: SetupItem[]): SetupSummary {
  if (items.some((i) => i.state === "erro")) return "atencao";
  const warnings = items.filter((i) => i.state === "aviso");
  if (!warnings.length) return "ok";
  return warnings.length === 1 && isUnreadable(warnings[0]) ? "indeterminado" : "atencao";
}

// ---- Volume history ----

export type VolumeBand = { tone: "ok" | "aviso" | "perigo"; title: string | null; text: string };
export type Volume = {
  peak: number; peakDay: string | null; lastUpload: string | null;
  cap: number; reason: "no_history" | "normal";
  daysSinceUpload: number | null; pause: "none" | "amarelo" | "laranja" | "vermelho";
  bmAgeDays: number | null; bmLevel: "block" | "warn" | "safe" | null;
  band: VolumeBand;
};

const DAY_MS = 86_400_000;
const daysSince = (from: string | null, now: Date) => {
  const t = from ? Date.parse(from) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((now.getTime() - t) / DAY_MS)) : null;
};

// daily volume suggestion: twice the biggest published day; it's guidance, not a block
export function volumeCap(o: { peak: number; peakDay: string | null; lastUpload: string | null; bmCreatedAt: string | null; now: Date }): Volume {
  const peak = Math.max(0, o.peak || 0);
  const reason = peak > 0 ? "normal" : "no_history";
  // shortcut: cap 1 without history ("1-1-1") is an assumption; the reference didn't show the number
  const cap = peak > 0 ? peak * 2 : 1;
  const daysSinceUpload = daysSince(o.lastUpload, o.now);
  const pause = daysSinceUpload === null ? "none" : daysSinceUpload > 90 ? "vermelho" : daysSinceUpload > 30 ? "laranja" : daysSinceUpload > 15 ? "amarelo" : "none";
  const bmAgeDays = daysSince(o.bmCreatedAt, o.now);
  // shortcut: "BM recente" < 30 days is an assumption (the reference's threshold wasn't read)
  const bmLevel = bmAgeDays === null ? null : bmAgeDays < 7 ? "block" : bmAgeDays < 30 ? "warn" : "safe";
  const band: VolumeBand =
    bmLevel === "block" ? { tone: "perigo", title: "BM muito recente", text: `Esta BM foi criada há ${bmAgeDays} ${bmAgeDays === 1 ? "dia" : "dias"}. Volume alto em BM nova aumenta o risco de restrições; recomendamos aguardar.` }
    : pause === "vermelho" ? { tone: "aviso", title: "Conta sem atividade há mais de 90 dias", text: "Considere começar pequeno antes de subir volume novamente." }
    : bmLevel === "warn" ? { tone: "aviso", title: "BM recente", text: `BM com ${bmAgeDays} dias. Comece com volume baixo (≤50 anúncios).` }
    : pause === "laranja" ? { tone: "aviso", title: "Conta sem atividade há mais de 30 dias", text: "Recomendamos retomar com 30-50% do seu pico anterior." }
    : pause === "amarelo" ? { tone: "aviso", title: "Conta sem atividade recente", text: "Mais de 15 dias sem uploads. Comece menor se sentir necessidade." }
    : reason === "no_history" ? { tone: "aviso", title: "Conta sem histórico", text: "Sugerimos começar com volume pequeno." }
    : { tone: "ok", title: null, text: `Sugestão de hoje: até ${cap} anúncios (2× do seu pico de ${peak}).` };
  return { peak, peakDay: o.peakDay, lastUpload: o.lastUpload, cap, reason, daysSinceUpload, pause, bmAgeDays, bmLevel, band };
}

// ---- Cleanup ----

export type CleanupFilter = "pausadas" | "sem_entrega" | "exceto_ativas";
export type CleanupAction = "ARCHIVED" | "DELETED";
export type CleanupCampaign = { id: string; name: string; effective_status: string; created_time?: string };

export const MAX_PREVIEW = 500;
export const MAX_EXEC = 100;

const STATUSES_BY_FILTER: Record<CleanupFilter, string[]> = {
  pausadas: ["PAUSED"],
  sem_entrega: ["PAUSED", "WITH_ISSUES"],
  exceto_ativas: ["PAUSED", "WITH_ISSUES", "ARCHIVED"],
};

// effective_status values requested from Meta (never ACTIVE; archived only when the action is delete)
export const cleanupStatuses = (filter: CleanupFilter, action: CleanupAction): string[] =>
  STATUSES_BY_FILTER[filter].filter((s) => s !== "ACTIVE" && s !== action && (s !== "ARCHIVED" || action === "DELETED"));

// campaigns the cleanup may touch: the filter's statuses, never ACTIVE, optionally older than N days
export function selectCleanup(list: CleanupCampaign[], o: { filter: CleanupFilter; action: CleanupAction; days?: number | null; now?: number }): CleanupCampaign[] {
  const ok = new Set(cleanupStatuses(o.filter, o.action));
  const cutoff = o.days && o.days > 0 ? (o.now ?? Date.now()) - o.days * 86_400_000 : null;
  return list.filter((c) => {
    if (c.effective_status === "ACTIVE" || !ok.has(c.effective_status)) return false;
    if (cutoff === null) return true;
    const t = Date.parse(c.created_time ?? "");
    return Number.isFinite(t) && t < cutoff; // without a known date it's left out of the age filter
  }).slice(0, MAX_PREVIEW);
}
