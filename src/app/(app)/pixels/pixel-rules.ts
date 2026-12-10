// Pure rules of the Pixels screen (no network): state, account filter, error translation and summary.
export type PixelState = "recebendo" | "parado" | "nunca" | "indisponivel";
// reference labels; a pixel with no Meta read = "Sem informação" (outside the Record)
export const PIXEL_STATE_LABEL: Record<PixelState, string> = { recebendo: "Com eventos", parado: "Parado", nunca: "Sem eventos ainda", indisponivel: "Indisponível" };
export const NO_INFO = "Sem informação";
const SEVEN_DAYS_MS = 7 * 86_400_000;
const THIRTY_DAYS_MS = 30 * 86_400_000;

// Meta's last_fired_time comes as "2026-11-20T10:00:00+0000"
export const parseMetaTime = (s: string | null | undefined): number | null => {
  const t = s ? Date.parse(s.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")) : NaN;
  return Number.isNaN(t) ? null : t;
};

// missing = never fired; Meta's is_unavailable overrides everything else
export function pixelState(last: string | null | undefined, now = Date.now(), unavailable = false): PixelState {
  if (unavailable) return "indisponivel";
  if (!last) return "nunca";
  const t = parseMetaTime(last);
  return t !== null && now - t < SEVEN_DAYS_MS ? "recebendo" : "parado";
}

// reference "em uso": used in a queue in the last 30 days or with an event in the last 7
export const isInUse = (state: PixelState | undefined, lastJobAt: string | null | undefined, now = Date.now()) =>
  state === "recebendo" || (!!lastJobAt && now - Date.parse(lastJobAt) < THIRTY_DAYS_MS);

// account state in the Accounts tab filter: active, disabled, or pending (any other Meta status)
export type AccountStatusFilter = "ativas" | "desativadas" | "pendencia" | "todas";
export const matchesAccountStatus = (status: string | null | undefined, f: AccountStatusFilter) =>
  f === "todas" || (f === "ativas" ? status === "ativa" : f === "desativadas" ? status === "desativada" : !!status && status !== "ativa" && status !== "desativada");

export type TargetAccount = { fb: string; name: string; bmId: string | null; bmName: string | null; active: boolean; status?: string | null; profile?: string | null };
export const NO_BM = "__sem_bm";

// fb = id without "act_"; bm "" = all, NO_BM = accounts with no known BM; pixels (optional) = the search also matches the account's pixel name/ID
export function filterAccounts(accounts: TargetAccount[], f: { q: string; bm: string; activeOnly: boolean; hideExisting: boolean; existing: Set<string>; pixels?: Map<string, { id: string; name: string }[]> }): TargetAccount[] {
  const t = f.q.trim().toLowerCase().replace(/^act_/, "");
  return accounts.filter((c) =>
    (!f.bm || (f.bm === NO_BM ? !c.bmId : c.bmId === f.bm))
    && (!f.activeOnly || c.active)
    && (!f.hideExisting || !f.existing.has(c.fb))
    && (!t || c.name.toLowerCase().includes(t) || c.fb.includes(t) || !!c.bmName?.toLowerCase().includes(t)
      || !!f.pixels?.get(c.fb)?.some((p) => p.id.includes(t) || p.name.toLowerCase().includes(t))));
}

// numeric BM ID typed by the user; null = invalid
export function parseBmId(s: string): string | null {
  const v = s.trim();
  return /^\d{5,25}$/.test(v) ? v : null;
}

// receives the MetaError (structural shape, so the network client isn't pulled in)
export function pixelErrorMessage(e: unknown): string {
  const m = e && typeof e === "object" && "kind" in e ? (e as { kind: string; userMessage?: string }) : null;
  if (m?.kind === "auth") return "Perfil expirado; reconecte em Perfis Facebook.";
  if (m?.kind === "permission") return "Sem permissão para compartilhar. Reconecte o perfil liberando business_management (ou dê ao usuário do sistema acesso ao pixel na BM).";
  return m?.userMessage || "Falha ao falar com a Meta.";
}

export type ResultItem = { alvo: string; ok: boolean; erro?: string };
export function summarizeResults(items: ResultItem[]): string {
  const ok = items.filter((i) => i.ok).length;
  const failedCount = items.length - ok;
  return [ok && `${ok} ${ok === 1 ? "feito" : "feitos"}`, failedCount && `${failedCount} com erro`].filter(Boolean).join(" · ") || "Nada feito";
}

// ---- Catalogs tab: catalogs from all profiles, read from Meta (nothing in the database) ----
export type CatalogPixel = { id: string; name: string; state?: PixelState; owner?: { id: string; name: string } | null };
export type PixelCatalog = { id: string; name: string; bmId: string; bmName: string; products: number | null; pixels?: CatalogPixel[] };

// the same catalog seen by 2 profiles appears once; the read that brought the pixels wins
export function mergeCatalogs(lists: PixelCatalog[][]): PixelCatalog[] {
  const m = new Map<string, PixelCatalog>();
  for (const c of lists.flat()) if (!m.has(c.id) || (!m.get(c.id)!.pixels && c.pixels)) m.set(c.id, c);
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// search matches catalog, BM and pixel name/ID; withoutPixel = pixels read and empty
export function filterPixelCatalogs(rows: PixelCatalog[], f: { q: string; bm: string; withoutPixel: boolean }): PixelCatalog[] {
  const t = f.q.trim().toLowerCase();
  return rows.filter((c) => (!f.bm || c.bmId === f.bm) && (!f.withoutPixel || c.pixels?.length === 0)
    && (!t || [c.name, c.id, c.bmName, c.bmId, ...(c.pixels ?? []).flatMap((p) => [p.name, p.id])].some((v) => v.toLowerCase().includes(t))));
}

export function groupByBm(rows: PixelCatalog[]): { id: string; name: string; catalogs: PixelCatalog[] }[] {
  const m = new Map<string, { id: string; name: string; catalogs: PixelCatalog[] }>();
  for (const c of rows) (m.get(c.bmId) ?? m.set(c.bmId, { id: c.bmId, name: c.bmName, catalogs: [] }).get(c.bmId)!).catalogs.push(c);
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
