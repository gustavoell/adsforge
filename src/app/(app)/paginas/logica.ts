// lógica pura da tela Páginas (testada em tests/paginas.test.ts)
import type { SortDir } from "@/lib/table";

// opções do filtro de Status na ordem da referência. O AdsForge guarda can_advertise e blacklisted:
// "Blacklist" filtra por blacklisted e "Sem permissão de anunciante" por can_advertise; as outras dependem de saúde por conta, que o sync ainda não traz.
export const STATUS_OPCOES: readonly { value: string; label: string; dot: string; indisponivel?: true }[] = [
  { value: "ok", label: "Sem problemas conhecidos", dot: "bg-emerald-500" },
  { value: "alguns", label: "Alguns problemas", dot: "bg-amber-500" },
  { value: "risco", label: "Em risco", dot: "bg-orange-500" },
  { value: "suspensa", label: "Suspensas", dot: "bg-red-500" },
  { value: "blacklist", label: "Blacklist", dot: "bg-red-900" },
  { value: "restrita", label: "Restritas pela Meta", dot: "bg-red-500" },
  { value: "sem_permissao", label: "Sem permissão de anunciante", dot: "bg-amber-500" },
  { value: "fora_lista", label: "Fora da lista da conta", dot: "bg-orange-500" },
  { value: "indisponivel", label: "Indisponíveis na conta", dot: "bg-orange-500" },
  { value: "sem_acesso", label: "Sem acesso por este perfil", dot: "bg-amber-500" },
  { value: "derrubada", label: "Derrubadas pela Meta", dot: "bg-red-500" },
];

export function casaStatus(filtro: string, canAdvertise: boolean, blacklisted = false): boolean {
  if (!filtro) return true;
  if (filtro === "blacklist") return blacklisted;
  if (filtro === "sem_permissao") return !canAdvertise;
  return false; // shortcut: sem dado de saúde/bloqueio por conta, nenhuma página casa; trocar quando o sync guardar isso
}

// filtro "Aptas na conta": sem conta escolhida (null) passa tudo; com conta, só as páginas que a Meta lista em promote_pages
export const casaApta = (aptas: ReadonlySet<string> | null, fbId: string) => !aptas || aptas.has(fbId);

// colunas da tabela de Páginas no menu Colunas (na ordem de exibição; "ig" vem escondida por padrão)
export const COLUNAS_PAGINAS = ["pagina", "slots", "status", "categoria", "acesso", "conexao", "origem", "ig"] as const;
export type ColunaPaginaId = (typeof COLUNAS_PAGINAS)[number];
export const COLUNAS_PADRAO: readonly ColunaPaginaId[] = COLUNAS_PAGINAS.filter((c) => c !== "ig");

// coluna Slots Disponíveis: o que a última sincronização de ads_volume guardou na página (null = nunca sincronizada)
export type Slots = { usados: number; limite: number | null; livres: number | null; sincronizadoEm: string };

export function slotsDaPagina(p: { ads_limit?: number | null; ads_running?: number | null; ads_volume_synced_at?: string | null } | undefined): Slots | null {
  if (!p?.ads_volume_synced_at || p.ads_running == null) return null;
  const limite = p.ads_limit ?? null;
  return { usados: p.ads_running, limite, livres: limite === null ? null : Math.max(0, limite - p.ads_running), sincronizadoEm: p.ads_volume_synced_at };
}

// ordenação da coluna: sem limite informado conta como sem restrição; não sincronizada (null) fica sempre no fim
export const ordemSlots = (s: Slots | null): number | null => (s ? s.livres ?? Infinity : null);

export { POR_PAGINA } from "@/lib/table";

type Store = Pick<Storage, "getItem" | "setItem">;
export type Ordem = { col: string; dir: SortDir } | null;
const chave = (id: string) => `adsforge:ordem:${id}`;

// ordenação guardada no navegador como na referência; coluna que não existe mais ou valor ruim = sem ordenação
export function lerOrdem(store: Store | null, id: string, cols: string[]): Ordem {
  try {
    const o = JSON.parse(store?.getItem(chave(id)) ?? "null");
    if (o && cols.includes(o.col) && (o.dir === "asc" || o.dir === "desc")) return { col: o.col, dir: o.dir };
  } catch { /* JSON ruim */ }
  return null;
}

export function salvarOrdem(store: Store | null, id: string, o: Ordem) {
  try { store?.setItem(chave(id), JSON.stringify(o)); } catch { /* cota/privado */ }
}

// ciclo da referência: sobe, desce, neutro
export const proximaOrdem = (o: Ordem, col: string): Ordem => (o?.col !== col ? { col, dir: "asc" } : o.dir === "asc" ? { col, dir: "desc" } : null);
