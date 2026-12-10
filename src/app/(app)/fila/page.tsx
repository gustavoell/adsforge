import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob } from "@/lib/bulk/queue";
import { createClient } from "@/lib/supabase/server";
import { AutoRefresh } from "./auto-refresh";
import { jobItems } from "./actions";
import { loadQueue } from "./queue-data";
import { QueueView } from "./queue-view";

export const metadata: Metadata = { title: "Fila de Processamento" };

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ job?: string; testes?: string }> }) {
  await connection(); // per-request data
  const me = await requireMember();
  const { job: open, testes: tests } = await searchParams;
  const { jobs, queueJobs, kpis, connections, now } = await loadQueue(me, await createClient());
  const openJob = queueJobs.find((j) => j.id === open && j.status !== "draft");
  // items of the job opened via ?job=: the same fields as when the card opens on screen
  const r = openJob ? await jobItems(openJob.id) : null;
  const items = r?.ok ? r.items : [];

  return (
    <>
      <AutoRefresh active={hasActiveJob(jobs)} />
      <QueueView jobs={queueJobs} openId={openJob?.id ?? null} items={items} canWrite={me.role !== "visualizador"} connections={connections} now={now} kpis={kpis} initialShowWarmup={tests === "1"} />
    </>
  );
}
