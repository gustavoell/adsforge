import type { SupabaseClient } from "@supabase/supabase-js";
import { canAct, type Role } from "@/lib/auth/permissions";
import { ACTIVE_JOB } from "@/lib/bulk/queue";
import { contasComProblema, diaSP, montarAlertas } from "@/lib/dashboard";

// Leituras do servidor MCP. Rodam com o cliente admin (a chave não tem sessão), então o recorte que o RLS faria
// é feito aqui: o dono vê tudo; gestor e visualizador, só as contas liberadas (canView) e os lotes delas ou criados por eles.
// Nada de token, segredo ou payload da Meta nas respostas.
export type Membro = { userId: string; role: Role; allowedAccountIds: Set<string> };
type Db = SupabaseClient;

// erro que o assistente pode ler (os outros viram uma mensagem genérica)
export class ErroFerramenta extends Error {}

const ok = <T>({ data, error }: { data: T | null; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data as T;
};
// null = sem recorte (dono)
const contasDe = (me: Membro): string[] | null => (me.role === "dono" ? null : [...me.allowedAccountIds]);

type Conta = { id: string; name: string; nickname: string | null; fb_account_id: string; currency: string | null; timezone: string | null; status: string | null; payment_state: string | null; archived: boolean; last_sync_at: string | null };

async function contasVisiveis(db: Db, me: Membro): Promise<Conta[]> {
  const ids = contasDe(me);
  let q = db.from("ad_accounts").select("id,name,nickname,fb_account_id,currency,timezone,status,payment_state,archived,last_sync_at").order("name");
  if (ids) q = q.in("id", ids);
  return ok(await q) as Conta[];
}

export async function listarContas(db: Db, me: Membro, { incluirArquivadas = false } = {}) {
  const contas = (await contasVisiveis(db, me)).filter((c) => incluirArquivadas || !c.archived);
  return {
    contas: contas.map((c) => ({
      id: c.id, nome: c.nickname || c.name, nome_facebook: c.name, id_facebook: c.fb_account_id, moeda: c.currency, fuso: c.timezone,
      status: c.status, pagamento: c.payment_state, arquivada: c.archived, ultima_sincronizacao: c.last_sync_at, pode_agir: canAct(me.role, c.id, me.allowedAccountIds),
    })),
  };
}

type Lote = { id: string; name: string; status: string; total: number; done: number; failed: number; created_by: string | null; created_at: string; deleted_at: string | null };
const COLS_LOTE = "id,name,status,total,done,failed,created_by,created_at,deleted_at";
type FiltroLotes = { status?: string[]; lixeira?: boolean; comFalhaDesde?: string; limite: number };

// mesmos lotes que o RLS de bulk_jobs mostraria: dono, criador, ou com item em conta visível
async function lotesVisiveis(db: Db, me: Membro, f: FiltroLotes): Promise<Lote[]> {
  const consulta = (sel: string) => {
    let q = db.from("bulk_jobs").select(sel);
    if (f.status?.length) q = q.in("status", f.status);
    if (!f.lixeira) q = q.is("deleted_at", null);
    if (f.comFalhaDesde) q = q.gt("failed", 0).gte("created_at", f.comFalhaDesde);
    return q.order("created_at", { ascending: false }).limit(f.limite);
  };
  const ids = contasDe(me);
  if (!ids) return ok(await consulta(COLS_LOTE)) as unknown as Lote[];
  const [meus, deContas] = await Promise.all([
    consulta(COLS_LOTE).eq("created_by", me.userId),
    consulta(`${COLS_LOTE},bulk_items!inner(ad_account_id)`).in("bulk_items.ad_account_id", ids).limit(1, { referencedTable: "bulk_items" }),
  ]);
  const porId = new Map<string, Lote>();
  for (const l of [...(ok(meus) as unknown as Lote[]), ...(ok(deContas) as unknown as Lote[])]) porId.set(l.id, l);
  return [...porId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, f.limite);
}

const lote = (l: Lote) => ({ id: l.id, nome: l.name, status: l.status, total: l.total, concluidos: l.done, falhas: l.failed, criado_em: l.created_at, na_lixeira: !!l.deleted_at });

export async function listarLotes(db: Db, me: Membro, { status, limite = 50, incluirLixeira = false }: { status?: string[]; limite?: number; incluirLixeira?: boolean } = {}) {
  return { lotes: (await lotesVisiveis(db, me, { status, lixeira: incluirLixeira, limite })).map(lote) };
}

// shortcut: até 1000 itens por lote (o PostgREST corta aí), paginar se aparecer lote maior
export async function verLote(db: Db, me: Membro, id: string) {
  const ids = contasDe(me);
  const l = ok(await db.from("bulk_jobs").select(COLS_LOTE).eq("id", id).maybeSingle()) as Lote | null;
  let q = db.from("bulk_items").select("id,level,parent_id,seq,name,status,fb_id,error,ad_account_id").eq("job_id", id).order("seq").limit(1000);
  if (ids) q = q.in("ad_account_id", ids);
  const itens = l ? (ok(await q) as { id: string; level: string; parent_id: string | null; seq: number; name: string; status: string; fb_id: string | null; error: string | null; ad_account_id: string }[]) : [];
  if (!l || (ids && l.created_by !== me.userId && !itens.length)) throw new ErroFerramenta("Lote não encontrado.");
  return {
    lote: lote(l),
    itens: itens.map((i) => ({ id: i.id, nivel: i.level, pai: i.parent_id, nome: i.name, status: i.status, id_facebook: i.fb_id, erro: i.error, conta: i.ad_account_id })),
  };
}

// o AdsForge não guarda as campanhas da Meta: as "sincronizadas" são as que ele publicou (item de campanha criado, com id do Facebook)
export async function listarCampanhas(db: Db, me: Membro, { conta, limite = 100 }: { conta?: string; limite?: number } = {}) {
  const ids = contasDe(me);
  if (conta && ids && !ids.includes(conta)) throw new ErroFerramenta("Conta não encontrada.");
  let q = db.from("bulk_items").select("fb_id,name,ad_account_id,job_id,started_at").eq("level", "campaign").eq("status", "done").not("fb_id", "is", null)
    .order("started_at", { ascending: false }).limit(limite);
  if (conta) q = q.eq("ad_account_id", conta);
  else if (ids) q = q.in("ad_account_id", ids);
  const [linhas, contas] = await Promise.all([q.then(ok), contasVisiveis(db, me)]);
  const nome = new Map(contas.map((c) => [c.id, c.nickname || c.name]));
  return {
    campanhas: (linhas as { fb_id: string; name: string; ad_account_id: string; job_id: string; started_at: string | null }[])
      .map((c) => ({ id_facebook: c.fb_id, nome: c.name, conta: c.ad_account_id, nome_conta: nome.get(c.ad_account_id) ?? null, lote: c.job_id, criada_em: c.started_at })),
  };
}

// mesmos números do Dashboard (src/app/(app)/dashboard/page.tsx), recortados pelas contas do membro
export async function resumoDashboard(db: Db, me: Membro, agora = new Date()) {
  const ids = contasDe(me);
  const desde = (d: number) => new Date(agora.getTime() - d * 86_400_000).toISOString();
  const hoje = new Date(`${diaSP(agora)}T00:00:00-03:00`).toISOString(); // São Paulo sem horário de verão
  const itens = (level: "ad" | "campaign", status: string, aPartir?: string) => {
    let q = db.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", level).eq("status", status);
    if (aPartir) q = q.gte("started_at", aPartir);
    if (ids) q = q.in("ad_account_id", ids);
    return q.then((r) => { if (r.error) throw new Error(r.error.message); return r.count ?? 0; });
  };
  const [contas, conexoes, campHoje, adsHoje, campSemana, okAds, falhas, fila, falhos24h] = await Promise.all([
    contasVisiveis(db, me),
    db.from("connections").select("status").then(ok) as Promise<{ status: string }[]>,
    itens("campaign", "done", hoje), itens("ad", "done", hoje), itens("campaign", "done", desde(7)), itens("ad", "done"), itens("ad", "failed"),
    lotesVisiveis(db, me, { status: [...ACTIVE_JOB], lixeira: true, limite: 1000 }),
    lotesVisiveis(db, me, { comFalhaDesde: desde(1), limite: 1000 }),
  ]);
  const vivas = contas.filter((c) => !c.archived);
  const proc = okAds + falhas;
  return {
    contas: { ativas: vivas.filter((c) => c.status === "ativa").length, total: vivas.length, com_problema: contasComProblema(vivas) },
    produtividade: { campanhas_hoje: campHoje, anuncios_hoje: adsHoje, campanhas_7_dias: campSemana },
    aprovacao: { taxa_percentual: proc ? Math.round((okAds / proc) * 100) : 0, anuncios_criados: okAds, anuncios_com_falha: falhas },
    lotes_na_fila: fila.length,
    alertas: montarAlertas(conexoes, vivas, falhos24h.length).map((a) => ({ tipo: a.tom, texto: a.t })),
  };
}
