// Regras puras da tela Pixels (sem rede): situação, filtro de contas, tradução de erro e resumo.
export type Situacao = "recebendo" | "parado" | "nunca" | "indisponivel";
// rótulos da referência; pixel sem leitura da Meta = "Sem informação" (fora do Record)
export const SITUACAO_LABEL: Record<Situacao, string> = { recebendo: "Com eventos", parado: "Parado", nunca: "Sem eventos ainda", indisponivel: "Indisponível" };
export const SEM_INFO = "Sem informação";
const SETE_DIAS_MS = 7 * 86_400_000;
const TRINTA_DIAS_MS = 30 * 86_400_000;

// last_fired_time da Meta vem como "2026-11-20T10:00:00+0000"
export const dataMeta = (s: string | null | undefined): number | null => {
  const t = s ? Date.parse(s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) : NaN;
  return Number.isNaN(t) ? null : t;
};

// ausente = nunca disparou; is_unavailable da Meta vence o resto
export function situacaoPixel(last: string | null | undefined, now = Date.now(), indisponivel = false): Situacao {
  if (indisponivel) return "indisponivel";
  if (!last) return "nunca";
  const t = dataMeta(last);
  return t !== null && now - t < SETE_DIAS_MS ? "recebendo" : "parado";
}

// "em uso" da referência: usado em fila nos últimos 30 dias ou com evento nos últimos 7
export const emUso = (situacao: Situacao | undefined, ultimaFila: string | null | undefined, now = Date.now()) =>
  situacao === "recebendo" || (!!ultimaFila && now - Date.parse(ultimaFila) < TRINTA_DIAS_MS);

// situação da conta no filtro da aba Contas: ativa, desativada, ou pendência (qualquer outro status da Meta)
export type SituacaoConta = "ativas" | "desativadas" | "pendencia" | "todas";
export const casaSituacaoConta = (status: string | null | undefined, f: SituacaoConta) =>
  f === "todas" || (f === "ativas" ? status === "ativa" : f === "desativadas" ? status === "desativada" : !!status && status !== "ativa" && status !== "desativada");

export type ContaAlvo = { fb: string; name: string; bmId: string | null; bmName: string | null; ativa: boolean; status?: string | null; perfil?: string | null };
export const SEM_BM = "__sem_bm";

// fb = id sem "act_"; bm "" = todas, SEM_BM = contas sem BM conhecida; pixels (opcional) = a busca casa também nome/ID do pixel da conta
export function filtrarContas(contas: ContaAlvo[], f: { q: string; bm: string; soAtivas: boolean; esconder: boolean; jaTem: Set<string>; pixels?: Map<string, { id: string; name: string }[]> }): ContaAlvo[] {
  const t = f.q.trim().toLowerCase().replace(/^act_/, "");
  return contas.filter((c) =>
    (!f.bm || (f.bm === SEM_BM ? !c.bmId : c.bmId === f.bm))
    && (!f.soAtivas || c.ativa)
    && (!f.esconder || !f.jaTem.has(c.fb))
    && (!t || c.name.toLowerCase().includes(t) || c.fb.includes(t) || !!c.bmName?.toLowerCase().includes(t)
      || !!f.pixels?.get(c.fb)?.some((p) => p.id.includes(t) || p.name.toLowerCase().includes(t))));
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

// ---- aba Catálogos: catálogos de todos os perfis, lidos na Meta (nada no banco) ----
export type PixelDoCatalogo = { id: string; name: string; situacao?: Situacao; dona?: { id: string; name: string } | null };
export type CatalogoPx = { id: string; name: string; bmId: string; bmName: string; products: number | null; pixels?: PixelDoCatalogo[] };

// o mesmo catálogo visto por 2 perfis aparece 1 vez; fica a leitura que trouxe os pixels
export function juntarCatalogos(listas: CatalogoPx[][]): CatalogoPx[] {
  const m = new Map<string, CatalogoPx>();
  for (const c of listas.flat()) if (!m.has(c.id) || (!m.get(c.id)!.pixels && c.pixels)) m.set(c.id, c);
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// busca casa nome/ID do catálogo, da BM e dos pixels; semPixel = pixels lidos e vazios
export function filtrarCatalogosPx(rows: CatalogoPx[], f: { q: string; bm: string; semPixel: boolean }): CatalogoPx[] {
  const t = f.q.trim().toLowerCase();
  return rows.filter((c) => (!f.bm || c.bmId === f.bm) && (!f.semPixel || c.pixels?.length === 0)
    && (!t || [c.name, c.id, c.bmName, c.bmId, ...(c.pixels ?? []).flatMap((p) => [p.name, p.id])].some((v) => v.toLowerCase().includes(t))));
}

export function agruparPorBm(rows: CatalogoPx[]): { id: string; name: string; catalogos: CatalogoPx[] }[] {
  const m = new Map<string, { id: string; name: string; catalogos: CatalogoPx[] }>();
  for (const c of rows) (m.get(c.bmId) ?? m.set(c.bmId, { id: c.bmId, name: c.bmName, catalogos: [] }).get(c.bmId)!).catalogos.push(c);
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
