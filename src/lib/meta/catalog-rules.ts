// Pure Catalog rules (no network): validates the name, filters the list, translates Meta errors.
export const MAX_CATALOG_NAME = 100;

export type CatalogListItem = { id: string; name: string; bmId: string; bmName: string; products: number | null; pixels?: { id: string; name: string }[] };

// null = valid name
export function validateCatalogName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Informe o nome do catálogo.";
  if (n.length > MAX_CATALOG_NAME) return `Use até ${MAX_CATALOG_NAME} caracteres.`;
  return null;
}

// search by name or ID; empty bm = all
export function filterCatalogs(rows: CatalogListItem[], q: string, bm: string): CatalogListItem[] {
  const t = q.trim().toLowerCase();
  return rows.filter((c) => (!bm || c.bmId === bm) && (!t || c.name.toLowerCase().includes(t) || c.id.includes(t)));
}

// takes the MetaError (structural shape, so the network client isn't pulled in)
export function catalogErrorMessage(e: unknown): string {
  const m = e && typeof e === "object" && "kind" in e ? (e as { kind: string; userMessage?: string }) : null;
  if (m?.kind === "auth") return "Perfil expirado; reconecte em Perfis Facebook.";
  if (m?.kind === "permission") return "Sem permissão de catálogo. Reconecte o perfil liberando a permissão catalog_management (ou dê acesso de catálogos ao usuário do sistema na BM).";
  return m?.userMessage || "Falha ao falar com a Meta.";
}
