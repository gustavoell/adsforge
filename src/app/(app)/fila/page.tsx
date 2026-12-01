import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob, isStuckPublishing } from "@/lib/bulk/queue";
import { summarizeItems, type ItemRow } from "@/lib/fila";
import { createClient } from "@/lib/supabase/server";
import { AutoRefresh } from "./auto-refresh";
import { itensDoLote } from "./actions";
import { FilaView, type FilaJob } from "./fila-view";

export const metadata: Metadata = { title: "Fila de Processamento" };

export default async function FilaPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const { job: open } = await searchParams;
  const sb = await createClient(); // RLS: só lotes e itens que o membro pode ver
  const { data } = await sb.from("bulk_jobs").select("id,name,status,config,total,done,failed,created_by,created_at,publishing_at,deleted_at").order("created_at", { ascending: false }).limit(200);
  const jobs = data ?? [];
  // os cartões do topo dizem "Anúncios ...": conta só itens de anúncio (campanha e conjunto ficam de fora)
  const count = (status: string) => sb.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", "ad").eq("status", status);
  // o PostgREST corta em ~1000 linhas por resposta: busca em páginas (até 20 mil itens)
  const ids = jobs.map((j) => j.id);
  const pairs: (ItemRow & { job_id: string })[] = [];
  const allItems = async () => {
    for (let p = 0; p < 20 && ids.length; p++) {
      const { data: page } = await sb.from("bulk_items").select("job_id,ad_account_id,level,status,error_kind,started_at,page_id:payload->>pageId").in("job_id", ids).order("id").range(p * 1000, p * 1000 + 999);
      pairs.push(...((page ?? []) as (ItemRow & { job_id: string })[]));
      if ((page?.length ?? 0) < 1000) break;
    }
  };
  const [pend, run, done, fail, , { data: accts }, { data: conns }] = await Promise.all([
    count("pending"), count("running"), count("done"), count("failed"), allItems(),
    sb.from("ad_accounts").select("id,name,nickname,connection_id,fb_account_id"),
    sb.from("connections").select("id,name,kind"),
  ]);
  const acct = new Map((accts ?? []).map((a) => [a.id as string, a]));
  const conn = new Map((conns ?? []).map((c) => [c.id as string, c]));
  const rowsOf = new Map<string, ItemRow[]>();
  for (const p of pairs) { const a = rowsOf.get(p.job_id) ?? []; a.push(p); rowsOf.set(p.job_id, a); }

  // criador ou dono (gestor); visualizador não vê botões
  const lotes: FilaJob[] = jobs.map((j) => {
    const sum = summarizeItems(rowsOf.get(j.id) ?? []);
    const accs = sum.accountIds.map((id) => acct.get(id)).filter((a) => !!a);
    const cids = [...new Set(accs.map((a) => a!.connection_id as string | null).filter((c): c is string => !!c))];
    const c = conn.get(cids[0] ?? "");
    const cfg = (j.config ?? {}) as {
      bidStrategy?: string; budget?: { mode?: string; amount?: number }; existingCampaign?: { budgetMode?: string }; objective?: string; campaignCount?: number;
      adSetsPerCampaign?: number; adsPerCreative?: number; creativeLevel?: string; campaignsPerCreative?: number; creatives?: string[];
    };
    return {
      id: j.id, name: j.name, status: j.status, total: j.total, done: j.done, failed: j.failed, createdAt: j.created_at, publishedAt: j.publishing_at, stuck: isStuckPublishing(j.status, j.publishing_at),
      accounts: accs.map((a) => `${a!.name}${a!.nickname ? ` ${a!.nickname}` : ""} ${a!.fb_account_id ?? ""}`).join(" "), accountIds: sum.accountIds,
      mine: me.role === "dono" || (me.role === "gestor" && j.created_by === me.userId),
      // filtro Tipo (CBO/ABO): com campanha existente vale o tipo dela
      deleted: !!j.deleted_at, existing: !!cfg.existingCampaign, bid: cfg.bidStrategy ?? null, budgetMode: cfg.existingCampaign?.budgetMode ?? cfg.budget?.mode ?? null,
      connectionIds: cids, connectionName: (c?.name as string) ?? null, connectionKind: (c?.kind as string) ?? null,
      levels: sum.levels, pages: sum.pages, kinds: sum.kinds, durationMs: sum.durationMs, endedAt: sum.endedAt,
      // resumo para a aba Configuração do painel
      cfg: {
        objective: cfg.objective ?? null, budget: cfg.budget?.amount ?? null, campaigns: cfg.campaignCount ?? null, adsetsPerCampaign: cfg.adSetsPerCampaign ?? null,
        adsPerAdset: cfg.adsPerCreative ?? null, creativeLevel: cfg.creativeLevel ?? null, campaignsPerCreative: cfg.campaignsPerCreative ?? null, creatives: cfg.creatives?.length ?? null,
      },
    };
  });
  const aberto = lotes.find((j) => j.id === open && j.status !== "draft");
  // itens do lote aberto por ?job=: os mesmos campos de quando o cartão abre na tela
  const r = aberto ? await itensDoLote(aberto.id) : null;
  const items = r?.ok ? r.items : [];
  const connections = (conns ?? []).map((c) => ({ id: c.id as string, name: c.name as string }));
  // a hora vai do servidor: HTML e hidratação mostram o mesmo "há …" (com Date.now() no cliente o minuto podia virar no meio)
  // eslint-disable-next-line react-hooks/purity -- componente de servidor: roda uma vez por requisição
  const now = Date.now();

  return (
    <>
      <AutoRefresh active={hasActiveJob(jobs)} />
      <FilaView
        jobs={lotes} openId={aberto?.id ?? null} items={items} canWrite={me.role !== "visualizador"} connections={connections} now={now}
        kpis={{ queued: pend.count ?? 0, running: run.count ?? 0, done: done.count ?? 0, failed: fail.count ?? 0 }}
      />
    </>
  );
}
