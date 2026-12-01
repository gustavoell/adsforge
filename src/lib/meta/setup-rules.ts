// Regras puras do "Verificar setup" e da "Limpeza" de uma conta (sem rede).

export type SetupState = "ok" | "aviso" | "erro";
export type SetupItem = { id: string; label: string; state: SetupState; detail: string; dica?: string };

export type SetupData = {
  account_status?: number;
  disable_reason?: number;
  funding_source_details?: { id?: string; display_string?: string } | null;
  currency?: string;
  timezone_name?: string;
  spend_cap?: string; // unidades menores; "0" ou ausente = sem limite
  amount_spent?: string;
  pixels: number | null; // null = não foi possível consultar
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
  if (code === 2) return { ...base, state: "erro", detail: `Bloqueada${reason && DISABLE_REASON[reason] ? ` (${DISABLE_REASON[reason]})` : ""}`, dica: "Peça revisão na Qualidade da Conta da Meta." };
  if (code === 3) return { ...base, state: "erro", detail: "Pendente", dica: "Quite o saldo devedor nas configurações de pagamento." };
  // um rótulo por código, como na referência
  if (code === 100) return { ...base, state: "erro", detail: "Pendente fechamento", dica: "Use outra conta de anúncio." };
  if (code === 101) return { ...base, state: "erro", detail: "Fechada", dica: "Use outra conta de anúncio." };
  if (code === 7) return { ...base, state: "aviso", detail: "Em análise de risco", dica: "Aguarde a Meta concluir a análise." };
  if (code === 8) return { ...base, state: "aviso", detail: "Aguardando liquidação", dica: "Aguarde a Meta concluir a liquidação." };
  if (code === 9) return { ...base, state: "aviso", detail: "Em carência", dica: "Quite o saldo antes do fim do período de carência." };
  return { ...base, state: "aviso", detail: code === undefined ? "Desconhecido" : `Código ${code}`, dica: "Confira a conta no Gerenciador." };
}

export function buildSetupChecklist(d: SetupData): SetupItem[] {
  const items: SetupItem[] = [statusItem(d.account_status, d.disable_reason)];

  const pay = d.funding_source_details?.display_string || d.funding_source_details?.id;
  items.push(pay
    ? { id: "pagamento", label: "Forma de pagamento", state: "ok", detail: d.funding_source_details?.display_string || "Cadastrada" }
    : { id: "pagamento", label: "Forma de pagamento", state: "erro", detail: "Nenhuma cadastrada", dica: "Adicione um cartão ou saldo antes de publicar." });

  items.push(d.currency && d.timezone_name
    ? { id: "moeda", label: "Moeda e fuso", state: "ok", detail: `${d.currency} • ${d.timezone_name}` }
    : { id: "moeda", label: "Moeda e fuso", state: "aviso", detail: "Não informados", dica: "Sincronize a conta ou confira no Gerenciador." });

  const cap = Number(d.spend_cap ?? 0), spent = Number(d.amount_spent ?? 0);
  if (!(cap > 0)) items.push({ id: "limite", label: "Limite de gasto", state: "ok", detail: "Sem limite definido" });
  else {
    const pct = Math.round((spent / cap) * 100);
    items.push(pct >= 100
      ? { id: "limite", label: "Limite de gasto", state: "erro", detail: `Limite atingido (${pct}%)`, dica: "Aumente ou remova o limite; os anúncios param de veicular." }
      : pct > 90
        ? { id: "limite", label: "Limite de gasto", state: "aviso", detail: `${pct}% do limite usado`, dica: "Aumente o limite antes que os anúncios parem." }
        : { id: "limite", label: "Limite de gasto", state: "ok", detail: `${pct}% do limite usado` });
  }

  items.push(d.pixels === null
    ? { id: "pixel", label: "Pixel", state: "aviso", detail: "Não foi possível consultar", dica: "O perfil pode não ter permissão de leitura de pixels." }
    : d.pixels > 0
      ? { id: "pixel", label: "Pixel", state: "ok", detail: `${d.pixels} ${d.pixels === 1 ? "pixel" : "pixels"}` }
      : { id: "pixel", label: "Pixel", state: "aviso", detail: "Nenhum pixel", dica: "Necessário para campanhas de vendas e cadastros." });

  items.push(d.pages > 0
    ? { id: "pagina", label: "Página", state: "ok", detail: `${d.pages} ${d.pages === 1 ? "página sincronizada" : "páginas sincronizadas"}` }
    : { id: "pagina", label: "Página", state: "erro", detail: "Nenhuma página no perfil da conta", dica: "Sincronize o perfil em Perfis Facebook ou dê acesso a uma página." });

  return items;
}

// resumo guardado na conta (coluna Setup): erro ou aviso pedem atenção, salvo quando o único aviso é algo que não deu para ler
export type SetupResumo = "ok" | "atencao" | "indeterminado";
const ILEGIVEL = (i: SetupItem) => (i.id === "pixel" && i.detail === "Não foi possível consultar") || (i.id === "status" && i.detail === "Desconhecido");
export function resumoSetup(items: SetupItem[]): SetupResumo {
  if (items.some((i) => i.state === "erro")) return "atencao";
  const avisos = items.filter((i) => i.state === "aviso");
  if (!avisos.length) return "ok";
  return avisos.length === 1 && ILEGIVEL(avisos[0]) ? "indeterminado" : "atencao";
}

// ---- Histórico de volume ----

export type VolumeFaixa = { tom: "ok" | "aviso" | "perigo"; titulo: string | null; texto: string };
export type Volume = {
  pico: number; picoDia: string | null; ultimoUpload: string | null;
  cap: number; reason: "no_history" | "normal";
  diasSemUpload: number | null; pausa: "none" | "amarelo" | "laranja" | "vermelho";
  bmIdade: number | null; bmNivel: "block" | "warn" | "safe" | null;
  faixa: VolumeFaixa;
};

const DIA = 86_400_000;
const dias = (de: string | null, agora: Date) => {
  const t = de ? Date.parse(de) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.floor((agora.getTime() - t) / DIA)) : null;
};

// sugestão de volume diário: o dobro do maior dia publicado; é referência, não bloqueio
export function volumeCap(o: { pico: number; picoDia: string | null; ultimoUpload: string | null; bmCreatedAt: string | null; agora: Date }): Volume {
  const pico = Math.max(0, o.pico || 0);
  const reason = pico > 0 ? "normal" : "no_history";
  // shortcut: cap 1 sem histórico ("1-1-1") é suposição; a referência não mostrou o número
  const cap = pico > 0 ? pico * 2 : 1;
  const diasSemUpload = dias(o.ultimoUpload, o.agora);
  const pausa = diasSemUpload === null ? "none" : diasSemUpload > 90 ? "vermelho" : diasSemUpload > 30 ? "laranja" : diasSemUpload > 15 ? "amarelo" : "none";
  const bmIdade = dias(o.bmCreatedAt, o.agora);
  // shortcut: "BM recente" < 30 dias é suposição (o limite da referência não foi lido)
  const bmNivel = bmIdade === null ? null : bmIdade < 7 ? "block" : bmIdade < 30 ? "warn" : "safe";
  const faixa: VolumeFaixa =
    bmNivel === "block" ? { tom: "perigo", titulo: "BM muito recente", texto: `Esta BM foi criada há ${bmIdade} ${bmIdade === 1 ? "dia" : "dias"}. Volume alto em BM nova aumenta o risco de restrições; recomendamos aguardar.` }
    : pausa === "vermelho" ? { tom: "aviso", titulo: "Conta sem atividade há mais de 90 dias", texto: "Considere começar pequeno antes de subir volume novamente." }
    : bmNivel === "warn" ? { tom: "aviso", titulo: "BM recente", texto: `BM com ${bmIdade} dias. Comece com volume baixo (≤50 anúncios).` }
    : pausa === "laranja" ? { tom: "aviso", titulo: "Conta sem atividade há mais de 30 dias", texto: "Recomendamos retomar com 30-50% do seu pico anterior." }
    : pausa === "amarelo" ? { tom: "aviso", titulo: "Conta sem atividade recente", texto: "Mais de 15 dias sem uploads. Comece menor se sentir necessidade." }
    : reason === "no_history" ? { tom: "aviso", titulo: "Conta sem histórico", texto: "Sugerimos começar com volume pequeno." }
    : { tom: "ok", titulo: null, texto: `Sugestão de hoje: até ${cap} anúncios (2× do seu pico de ${pico}).` };
  return { pico, picoDia: o.picoDia, ultimoUpload: o.ultimoUpload, cap, reason, diasSemUpload, pausa, bmIdade, bmNivel, faixa };
}

// ---- Limpeza ----

export type CleanupFiltro = "pausadas" | "sem_entrega" | "exceto_ativas";
export type CleanupAcao = "ARCHIVED" | "DELETED";
export type CleanupCampaign = { id: string; name: string; effective_status: string; created_time?: string };

export const MAX_PREVIEW = 500;
export const MAX_EXEC = 100;

const POR_FILTRO: Record<CleanupFiltro, string[]> = {
  pausadas: ["PAUSED"],
  sem_entrega: ["PAUSED", "WITH_ISSUES"],
  exceto_ativas: ["PAUSED", "WITH_ISSUES", "ARCHIVED"],
};

// effective_status pedidos à Meta (nunca ACTIVE; arquivadas só entram quando a ação é excluir)
export const cleanupStatuses = (filtro: CleanupFiltro, acao: CleanupAcao): string[] =>
  POR_FILTRO[filtro].filter((s) => s !== "ACTIVE" && s !== acao && (s !== "ARCHIVED" || acao === "DELETED"));

// campanhas que a limpeza pode tocar: status do filtro, nunca ACTIVE, opcionalmente mais velhas que N dias
export function selectCleanup(list: CleanupCampaign[], o: { filtro: CleanupFiltro; acao: CleanupAcao; dias?: number | null; now?: number }): CleanupCampaign[] {
  const ok = new Set(cleanupStatuses(o.filtro, o.acao));
  const limite = o.dias && o.dias > 0 ? (o.now ?? Date.now()) - o.dias * 86_400_000 : null;
  return list.filter((c) => {
    if (c.effective_status === "ACTIVE" || !ok.has(c.effective_status)) return false;
    if (limite === null) return true;
    const t = Date.parse(c.created_time ?? "");
    return Number.isFinite(t) && t < limite; // sem data conhecida não entra no filtro de idade
  }).slice(0, MAX_PREVIEW);
}
