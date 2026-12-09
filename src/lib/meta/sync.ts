import { decrypt } from "@/lib/crypto";
import { appSecretOf } from "./app-secret";
import { graph, graphPaged, MetaError, type Paginado } from "./client";
import { mensagemMeta } from "./erros";
import { toMinorUnits } from "./money";
import type { AccountRow, PageRow, Store } from "./store";

export type SyncDeps = { graph: typeof graph; graphPaged: typeof graphPaged; db: Store };

const ACCT_FIELDS = "name,currency,timezone_name,account_status,amount_spent,balance,funding_source_details,business{id,name}";
const PAGE_FIELDS = "name,category,picture{url},instagram_business_account{id,username},tasks";
const LIMIT = 100; // itens por página da Meta (o padrão é 25)
const CONCORRENCIA = 4;

type RawAcct = {
  id: string;
  name?: string;
  currency?: string;
  timezone_name?: string;
  account_status?: number;
  amount_spent?: string;
  balance?: string;
  funding_source_details?: { display_string?: string };
  business?: { id: string; name?: string };
};
type RawPage = {
  id: string;
  name?: string;
  category?: string;
  picture?: { data?: { url?: string } };
  instagram_business_account?: { id: string; username?: string };
  tasks?: string[];
};

// um valor por código da Meta (account_status); 1/2/101 mantêm o valor antigo porque outras telas comparam com ele
const STATUS_CODE: Record<number, string> = {
  1: "ativa", 2: "desativada", 3: "pendente", 7: "em análise de risco", 8: "aguardando liquidação", 9: "em carência",
  100: "pendente fechamento", 101: "encerrada",
};
export function accountStatusLabel(code: number | undefined): string | null {
  if (code === undefined || code === null) return null;
  return STATUS_CODE[code] ?? String(code);
}

export const AVISO_PARCIAL = "Sincronizado em parte: o Facebook não liberou parte das listas. Nada foi apagado; sincronize de novo mais tarde.";

// fn em cada item com no máximo `limite` em andamento; resultados na ordem de xs.
// No primeiro erro para de iniciar novas, espera as que já saíram e rejeita com esse erro.
export async function mapLimit<T, R>(xs: readonly T[], limite: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length);
  let prox = 0;
  let falha: { erro: unknown } | undefined;
  const trabalhador = async () => {
    while (!falha && prox < xs.length) {
      const i = prox++;
      try {
        out[i] = await fn(xs[i]);
      } catch (erro) {
        falha ??= { erro };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limite), xs.length) }, trabalhador));
  if (falha) throw falha.erro;
  return out;
}

const num = (s?: string) => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));

export async function syncConnection(connectionId: string, deps: Partial<SyncDeps> = {}) {
  const db = deps.db ?? (await import("./store")).supabaseStore();
  const gp0 = deps.graphPaged ?? graphPaged;
  const g0 = deps.graph ?? graph;
  const conn = await db.getConnection(connectionId);
  if (!conn) throw new Error("Conexão não encontrada.");
  try {
    const token = decrypt(conn.token_enc);
    // o proof usa o segredo do app que emitiu o token (kind 'app' = o da própria conexão)
    const appSecret = appSecretOf(conn);
    const proxy = conn.proxy ?? null;
    if (proxy && "blocked" in proxy) throw new MetaError(proxy.blocked, 0, "invalid", proxy.blocked);
    const gp = ((t, path, params = {}, o = {}) => gp0(t, path, { limit: LIMIT, ...params }, { ...o, appSecret, proxy })) as typeof graphPaged;
    const g = ((t, path, o = {}) => g0(t, path, { ...o, appSecret, proxy })) as typeof graph;
    // lista que a Meta recusa por permissão não derruba as outras, mas marca a leitura como incompleta
    let incompleto = false;
    const tolerant = <T>(p: Promise<T[]>) =>
      p.catch((e) => {
        if (e instanceof MetaError && e.kind === "permission") { incompleto = true; return [] as T[]; }
        throw e;
      });
    // lista cortada no teto de páginas também não prova que o resto sumiu
    const marca = <T>(xs: Paginado<T>) => { if (xs.incompleto) incompleto = true; return xs; };
    const list = <T>(path: string, params: Record<string, unknown> = {}) => tolerant(gp<T>(token, path, params).then(marca));

    let businesses: { id: string; name: string }[];
    const rawAccts: RawAcct[] = [];
    // usuário do sistema: só o que foi liberado a ele (contas e páginas atribuídas), não a BM inteira
    rawAccts.push(...marca(await gp<RawAcct>(token, "me/adaccounts", { fields: ACCT_FIELDS })));
    const pages = marca(await gp<RawPage>(token, "me/accounts", { fields: PAGE_FIELDS }));
    if (conn.kind !== "system_user") {
      businesses = marca(await gp<{ id: string; name: string }>(token, "me/businesses", { fields: "id,name" }));
      const edges = businesses.flatMap((b) => ["owned_ad_accounts", "client_ad_accounts"].map((edge) => `${b.id}/${edge}`));
      for (const lidas of await mapLimit(edges, CONCORRENCIA, (path) => list<RawAcct>(path, { fields: ACCT_FIELDS }))) rawAccts.push(...lidas);
    } else {
      const bms = new Map<string, string>();
      for (const a of rawAccts) if (a.business?.id) bms.set(a.business.id, a.business.name ?? a.business.id);
      const bm = conn.fb_business_id;
      if (bm && !bms.has(bm)) {
        const b = await g<{ name?: string }>(token, bm, { params: { fields: "id,name" } }).catch(() => null);
        if (b?.name) bms.set(bm, b.name);
      }
      businesses = [...bms].map(([id, name]) => ({ id, name }));
    }

    const now = new Date().toISOString();
    const accounts = new Map<string, AccountRow>();
    for (const a of rawAccts) {
      accounts.set(a.id, {
        fb_account_id: a.id,
        name: a.name ?? a.id,
        currency: a.currency ?? null,
        timezone: a.timezone_name ?? null,
        status: accountStatusLabel(a.account_status),
        amount_spent: num(a.amount_spent),
        balance: num(a.balance),
        payment_state: a.funding_source_details?.display_string ?? null,
        last_sync_at: now,
        spend_today: null, spend_yesterday: null, spend_read_at: null,
        fb_business_id: a.business?.id ?? null, bm_created_at: null,
      });
    }
    const pageRows = new Map<string, PageRow>();
    for (const p of pages) {
      pageRows.set(p.id, {
        fb_page_id: p.id,
        name: p.name ?? p.id,
        picture_url: p.picture?.data?.url ?? null,
        ig_account_id: p.instagram_business_account?.id ?? null,
        ig_username: p.instagram_business_account?.username ?? null,
        can_advertise: p.tasks ? p.tasks.includes("ADVERTISE") : true,
        category: p.category || null,
      });
    }
    // pixels em lote (?ids=, 50 contas por chamada); um id recusado derruba o lote, então esse lote cai para uma chamada por conta
    const pixels: { fb_account_id: string; fb_pixel_id: string; name: string }[] = [];
    const ids = [...accounts.keys()];
    for (let i = 0; i < ids.length; i += 50) {
      const lote = ids.slice(i, i + 50);
      const r = await g<Record<string, { adspixels?: { data?: { id: string; name?: string }[]; paging?: { next?: string } } }>>(token, "", { params: { ids: lote.join(","), fields: `adspixels.limit(${LIMIT}){id,name}` } })
        .catch((e) => { if (e instanceof MetaError && (e.kind === "permission" || e.kind === "invalid")) return null; throw e; });
      // conta com mais pixels que o limite do lote (paging.next) também é lida inteira, uma chamada só para ela
      const lidos = await mapLimit(lote, CONCORRENCIA, async (id) => {
        const doLote = r?.[id]?.adspixels;
        return r && !doLote?.paging?.next ? doLote?.data ?? [] : list<{ id: string; name?: string }>(`${id}/adspixels`, { fields: "id,name" });
      });
      lote.forEach((id, k) => { for (const px of lidos[k]) pixels.push({ fb_account_id: id, fb_pixel_id: px.id, name: px.name ?? px.id }); });
    }

    // gasto de hoje/ontem (no fuso da conta) e criação das BMs, em lote à parte: são só números de exibição,
    // então lote recusado fica sem valor (null) e não derruba a sincronização nem cai para uma chamada por conta
    const exibicao = (e: unknown) => { if (e instanceof MetaError && e.kind !== "auth") return null; throw e; };
    const lotes = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / 50) }, (_, i) => xs.slice(i * 50, i * 50 + 50));
    const gastos = ([["today", "spend_today"], ["yesterday", "spend_yesterday"]] as const).flatMap(([preset, campo]) => lotes(ids).map((lote) => ({ preset, campo, lote })));
    await mapLimit(gastos, CONCORRENCIA, async ({ preset, campo, lote }) => {
      const r = await g<Record<string, { insights?: { data?: { spend?: string }[] } }>>(token, "", { params: { ids: lote.join(","), fields: `insights.date_preset(${preset}){spend}` } }).catch(exibicao);
      if (!r) return;
      for (const id of lote) {
        const a = accounts.get(id)!;
        // conta sem linha de insights no período gastou 0
        a[campo] = toMinorUnits(Number(r[id]?.insights?.data?.[0]?.spend ?? 0) || 0, a.currency ?? "BRL");
        a.spend_read_at = now;
      }
    });
    // created_time fora do business{} de adaccounts: um erro de permissão ali derrubaria a lista inteira
    const bmIds = [...new Set([...accounts.values()].map((a) => a.fb_business_id).filter((b): b is string => !!b))];
    for (const lote of lotes(bmIds)) {
      const r = await g<Record<string, { created_time?: string }>>(token, "", { params: { ids: lote.join(","), fields: "created_time" } }).catch(exibicao);
      for (const a of accounts.values()) if (a.fb_business_id && lote.includes(a.fb_business_id)) a.bm_created_at = r?.[a.fb_business_id]?.created_time ?? null;
    }

    await db.saveBusinesses(connectionId, businesses.map((b) => ({ fb_business_id: b.id, name: b.name })));
    await db.saveAccounts(connectionId, [...accounts.values()]);
    await db.savePages(connectionId, [...pageRows.values()]);
    await db.savePixels(pixels);
    // só uma leitura completa pode dizer que algo saiu do acesso
    if (!incompleto) {
      await db.markMissing(connectionId, ids);
      await db.prune(connectionId, { pages: [...pageRows.keys()], businesses: businesses.map((b) => b.id), accounts: ids, pixels: pixels.map((p) => p.fb_pixel_id) });
    }
    // permissões liberadas (perfil/app); usuário do sistema não tem /me/permissions
    const perms = conn.kind === "system_user" ? null : await gp<{ permission: string; status: string }>(token, "me/permissions").catch(() => null);
    await db.patchConnection(connectionId, {
      status: "ok", last_error: incompleto ? AVISO_PARCIAL : null, last_sync_at: now,
      ...(perms ? { permissions: perms.filter((p) => p.status === "granted").map((p) => p.permission) } : {}),
    });
    return { accounts: accounts.size, pages: pageRows.size, pixels: pixels.length, incompleto };
  } catch (e) {
    const m = e instanceof MetaError ? e : null;
    await db.patchConnection(connectionId, {
      status: m?.kind === "auth" ? "expired" : "error",
      last_error: mensagemMeta(e, "Falha inesperada na sincronização."),
    });
    throw e;
  }
}
