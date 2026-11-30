// Regras puras da tela Pixels (sem rede): situação, filtro de contas, tradução de erro e resumo.
export type Situacao = "recebendo" | "parado" | "nunca";
export const SITUACAO_LABEL: Record<Situacao, string> = { recebendo: "Recebendo eventos", parado: "Sem eventos recentes", nunca: "Sem eventos ainda" };
const SETE_DIAS_MS = 7 * 86_400_000;

// last_fired_time da Meta vem como "2026-11-20T10:00:00+0000"; ausente = nunca disparou
export function situacaoPixel(last: string | null | undefined, now = Date.now()): Situacao {
  if (!last) return "nunca";
  const t = Date.parse(last.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return !Number.isNaN(t) && now - t < SETE_DIAS_MS ? "recebendo" : "parado";
}

export type ContaAlvo = { fb: string; name: string; bmId: string | null; bmName: string | null; ativa: boolean };
export const SEM_BM = "__sem_bm";

// fb = id sem "act_"; bm "" = todas, SEM_BM = contas sem BM conhecida
export function filtrarContas(contas: ContaAlvo[], f: { q: string; bm: string; soAtivas: boolean; esconder: boolean; jaTem: Set<string> }): ContaAlvo[] {
  const t = f.q.trim().toLowerCase().replace(/^act_/, "");
  return contas.filter((c) =>
    (!f.bm || (f.bm === SEM_BM ? !c.bmId : c.bmId === f.bm))
    && (!f.soAtivas || c.ativa)
    && (!f.esconder || !f.jaTem.has(c.fb))
    && (!t || c.name.toLowerCase().includes(t) || c.fb.includes(t) || !!c.bmName?.toLowerCase().includes(t)));
}

// ID numérico de BM digitado pelo usuário; null = inválido
export function idDeBm(s: string): string | null {
  const v = s.trim();
  return /^\d{5,25}$/.test(v) ? v : null;
}

// recebe o MetaError (forma estrutural, para não puxar o cliente de rede)
export function mensagemPixel(e: unknown): string {
  const m = e && typeof e === "object" && "kind" in e ? (e as { kind: string; userMessage?: string }) : null;
  if (m?.kind === "auth") return "Perfil expirado; reconecte em Perfis Facebook.";
  if (m?.kind === "permission") return "Sem permissão para compartilhar. Reconecte o perfil liberando business_management (ou dê ao usuário do sistema acesso ao pixel na BM).";
  return m?.userMessage || "Falha ao falar com a Meta.";
}

export type ItemResultado = { alvo: string; ok: boolean; erro?: string };
export function resumoResultado(itens: ItemResultado[]): string {
  const ok = itens.filter((i) => i.ok).length;
  const erro = itens.length - ok;
  return [ok && `${ok} ${ok === 1 ? "feito" : "feitos"}`, erro && `${erro} com erro`].filter(Boolean).join(" · ") || "Nada feito";
}
