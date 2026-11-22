import Link from "next/link";
import { ActionButton } from "@/components/action-button";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob, isStuckPublishing, JOB_LABEL } from "@/lib/bulk/queue";
import { createClient } from "@/lib/supabase/server";
import { backToDraft, cancelJob, retryFailed } from "./actions";
import { AutoRefresh } from "./auto-refresh";

type Job = { id: string; name: string; status: string; total: number; done: number; failed: number; created_by: string | null; created_at: string; publishing_at: string | null };
const LEVEL = { campaign: "Campanha", adset: "Conjunto", ad: "Anúncio" } as const;
const ITEM = { pending: "Pendente", running: "Executando", done: "Criado", failed: "Falhou", canceled: "Cancelado" } as const;
const tone = (s: string) => s === "failed" ? "bg-destructive/10 text-destructive" : s === "done" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted";

export default async function FilaPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const me = await requireMember();
  const { job: open } = await searchParams;
  const sb = await createClient();
  const { data } = await sb.from("bulk_jobs").select("id,name,status,total,done,failed,created_by,created_at,publishing_at").order("created_at", { ascending: false }).limit(50);
  const jobs = (data ?? []) as Job[];
  const rascunhos = jobs.filter((j) => j.status === "draft");
  const lotes = jobs.filter((j) => j.status !== "draft");
  const aberto = lotes.find((j) => j.id === open);
  const [{ data: items }, { data: accts }] = aberto
    ? await Promise.all([
        sb.from("bulk_items").select("id,level,name,status,error,attempts,ad_account_id").eq("job_id", aberto.id).order("seq").limit(1000),
        sb.from("ad_accounts").select("id,name"),
      ])
    : [{ data: null }, { data: null }];
  const acct = new Map((accts ?? []).map((a) => [a.id as string, a.name as string]));
  // criador ou dono (gestor); visualizador não vê botões
  const meu = (j: Job) => me.role === "dono" || (me.role === "gestor" && j.created_by === me.userId);
  const now = Date.now();

  return (
    <div className="max-w-5xl space-y-6">
      <AutoRefresh active={hasActiveJob(jobs)} />
      <h1 className="text-2xl font-semibold">Fila</h1>

      {rascunhos.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Rascunhos</h2>
          <ul className="space-y-2">
            {rascunhos.map((j) => (
              <li key={j.id} className="flex items-center justify-between rounded-xl border p-3 text-sm">
                <span>{j.name}</span>
                {meu(j) && <Link href={`/criar-campanha?rascunho=${j.id}`} className="text-primary underline-offset-4 hover:underline">Continuar</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Lotes</h2>
        {lotes.length === 0 && <p className="text-sm text-muted-foreground">Nenhum lote ainda.</p>}
        <ul className="space-y-2">
          {lotes.map((j) => {
            const pct = j.total ? Math.min(100, Math.round(((j.done + j.failed) / j.total) * 100)) : 0;
            return (
              <li key={j.id} className="space-y-2 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/fila?job=${j.id}`} className="font-medium hover:underline">{j.name}</Link>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${tone(j.status)}`}>{JOB_LABEL[j.status] ?? j.status}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                  <span>{j.done} de {j.total} criados{j.failed ? ` · ${j.failed} com falha` : ""} · {new Date(j.created_at).toLocaleString("pt-BR")}</span>
                  {meu(j) && ["done", "partial", "failed"].includes(j.status) && j.failed > 0 && <ActionButton run={retryFailed.bind(null, j.id)}>Tentar de novo os que falharam</ActionButton>}
                  {meu(j) && ["queued", "running"].includes(j.status) && <ActionButton variant="destructive" confirmText="Cancelar este lote? Os itens pendentes não serão criados." run={cancelJob.bind(null, j.id)}>Cancelar</ActionButton>}
                  {meu(j) && isStuckPublishing(j.status, j.publishing_at, now) && <ActionButton run={backToDraft.bind(null, j.id)} confirmText="Apagar os itens deste lote e voltar a rascunho?">Voltar a rascunho</ActionButton>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {aberto && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">Itens de “{aberto.name}”</h2>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr><th className="px-3 py-2">Nível</th><th className="px-3 py-2">Nome</th><th className="px-3 py-2">Conta</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Erro</th></tr>
              </thead>
              <tbody>
                {(items ?? []).map((i) => (
                  <tr key={i.id} className="border-t align-top">
                    <td className="px-3 py-2">{LEVEL[i.level as keyof typeof LEVEL]}</td>
                    <td className="px-3 py-2">{i.name}</td>
                    <td className="px-3 py-2">{acct.get(i.ad_account_id) ?? "—"}</td>
                    <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs ${tone(i.status)}`}>{ITEM[i.status as keyof typeof ITEM]}</span></td>
                    <td className="px-3 py-2 text-destructive">{i.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
