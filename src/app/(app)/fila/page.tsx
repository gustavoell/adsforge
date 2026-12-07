import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob } from "@/lib/bulk/queue";
import { createClient } from "@/lib/supabase/server";
import { AutoRefresh } from "./auto-refresh";
import { itensDoLote } from "./actions";
import { carregarFila } from "./dados";
import { FilaView } from "./fila-view";

export const metadata: Metadata = { title: "Fila de Processamento" };

export default async function FilaPage({ searchParams }: { searchParams: Promise<{ job?: string; testes?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const { job: open, testes } = await searchParams;
  const { jobs, lotes, kpis, connections, now } = await carregarFila(me, await createClient());
  const aberto = lotes.find((j) => j.id === open && j.status !== "draft");
  // itens do lote aberto por ?job=: os mesmos campos de quando o cartão abre na tela
  const r = aberto ? await itensDoLote(aberto.id) : null;
  const items = r?.ok ? r.items : [];

  return (
    <>
      <AutoRefresh active={hasActiveJob(jobs)} />
      <FilaView jobs={lotes} openId={aberto?.id ?? null} items={items} canWrite={me.role !== "visualizador"} connections={connections} now={now} kpis={kpis} initialShowWarmup={testes === "1"} />
    </>
  );
}
