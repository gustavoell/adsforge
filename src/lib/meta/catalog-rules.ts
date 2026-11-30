// Regras puras do Catálogo (sem rede): valida nome, filtra a lista, traduz erro da Meta.
export const MAX_NOME_CATALOGO = 100;

export type Catalogo = { id: string; name: string; bmId: string; bmName: string; products: number | null; pixels?: { id: string; name: string }[] };

// null = nome válido
export function validarNomeCatalogo(nome: string): string | null {
  const n = nome.trim();
  if (!n) return "Informe o nome do catálogo.";
  if (n.length > MAX_NOME_CATALOGO) return `Use até ${MAX_NOME_CATALOGO} caracteres.`;
  return null;
}

// busca por nome ou ID; bm vazio = todas
export function filtrarCatalogos(rows: Catalogo[], q: string, bm: string): Catalogo[] {
  const t = q.trim().toLowerCase();
  return rows.filter((c) => (!bm || c.bmId === bm) && (!t || c.name.toLowerCase().includes(t) || c.id.includes(t)));
}

// recebe o MetaError (forma estrutural, para não puxar o cliente de rede)
export function mensagemCatalogo(e: unknown): string {
  const m = e && typeof e === "object" && "kind" in e ? (e as { kind: string; userMessage?: string }) : null;
  if (m?.kind === "auth") return "Perfil expirado; reconecte em Perfis Facebook.";
  if (m?.kind === "permission") return "Sem permissão de catálogo. Reconecte o perfil liberando a permissão catalog_management (ou dê acesso de catálogos ao usuário do sistema na BM).";
  return m?.userMessage || "Falha ao falar com a Meta.";
}
