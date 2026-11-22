import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob, isStuckPublishing } from "@/lib/bulk/queue";
import { createClient } from "@/lib/supabase/server";
import { AutoRefresh } from "./auto-refresh";
import { FilaView, type FilaItem, type FilaJob } from "./fila-view";

export default async function FilaPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const { job: open } = await searchParams;
  const sb = await createClient(); // RLS: só lotes e itens que o membro pode ver
  const { data } = await sb.from("bulk_jobs").select("id,name,status,total,done,failed,created_by,created_at,publishing_at").order("created_at", { ascending: false }).limit(200);
  const jobs = data ?? [];
  const count = (status: string) => sb.from("bulk_items").select("id", { count: "exact", head: true }).eq("status", status);
  const [pend, run, done, fail, { data: pairs }, { data: accts }] = await Promise.all([
    count("pending"), count("running"), count("done"), count("failed"),
    jobs.length ? sb.from("bulk_items").select("job_id,ad_account_id").in("job_id", jobs.map((j) => j.id)).limit(10000) : Promise.resolve({ data: [] }),
    sb.from("ad_accounts").select("id,name,nickname"),
  ]);
  const acct = new Map((accts ?? []).map((a) => [a.id as string, `${a.name}${a.nickname ? ` ${a.nickname}` : ""}`]));
  const names = new Map((accts ?? []).map((a) => [a.id as string, a.name as string]));
  const accountsOf = new Map<string, Set<string>>();
  for (const p of pairs ?? []) {
    const n = acct.get(p.ad_account_id as string);
    if (n) accountsOf.set(p.job_id as string, (accountsOf.get(p.job_id as string) ?? new Set()).add(n));
  }
  // criador ou dono (gestor); visualizador não vê botões
  const lotes: FilaJob[] = jobs.map((j) => ({
    id: j.id, name: j.name, status: j.status, total: j.total, done: j.done, failed: j.failed, createdAt: j.created_at, stuck: isStuckPublishing(j.status, j.publishing_at),
    accounts: [...(accountsOf.get(j.id) ?? [])].join(" "), mine: me.role === "dono" || (me.role === "gestor" && j.created_by === me.userId),
  }));
  const aberto = lotes.find((j) => j.id === open && j.status !== "draft");
  const { data: rows } = aberto ? await sb.from("bulk_items").select("id,level,name,status,error,ad_account_id").eq("job_id", aberto.id).order("seq").limit(1000) : { data: null };
  const items: FilaItem[] = (rows ?? []).map((i) => ({ id: i.id, level: i.level, name: i.name, status: i.status, error: i.error, account: names.get(i.ad_account_id) ?? "—" }));

  return (
    <>
      <AutoRefresh active={hasActiveJob(jobs)} />
      <FilaView
        jobs={lotes} openId={aberto?.id ?? null} items={items} canWrite={me.role !== "visualizador"}
        kpis={{ queued: pend.count ?? 0, running: run.count ?? 0, done: done.count ?? 0, failed: fail.count ?? 0 }}
      />
    </>
  );
}
