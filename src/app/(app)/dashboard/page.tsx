import { connection } from "next/server";
import { CheckCircle2, ChevronRight, ListChecks, ShieldCheck, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { requireMember } from "@/lib/auth/require-member";
import { ACTIVE_JOB } from "@/lib/bulk/queue";
import { montarAlertas, serieDiaria } from "@/lib/dashboard";
import { actionLabel, tipoLabel } from "@/lib/labels";
import { accountToken } from "@/lib/meta/account-token";
import { graph } from "@/lib/meta/client";
import { approvalRate } from "@/lib/meta/manage";
import { createClient } from "@/lib/supabase/server";
import { CreatedChart } from "./chart";
import { Kpi } from "./kpi";

const SAMPLE = 100; // anúncios mais recentes consultados na Meta para a taxa de aprovação
const card = "rounded-2xl border border-border bg-card p-5";

export default async function DashboardPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient();
  // eslint-disable-next-line react-hooks/purity -- componente de servidor: roda uma vez por requisição
  const desde = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const ads = () => sb.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", "ad").eq("status", "done");
  const [{ data: contas }, { data: conexoes }, { data: perDay }, { data: recentes }, { data: amostra }, semanaQ, totalQ, filaQ] = await Promise.all([
    sb.from("ad_accounts").select("id,name,nickname,status,payment_state,archived,fb_account_id,connection_id"),
    sb.from("connections").select("id,name,status,last_error"),
    sb.rpc("created_per_day", { p_days: 90 }),
    sb.from("activity_log").select("id,action,target_type,result,created_at,actor_name").order("created_at", { ascending: false }).limit(8),
    sb.from("bulk_items").select("fb_id,ad_account_id,bulk_jobs!inner(deleted_at)").is("bulk_jobs.deleted_at", null).eq("level", "ad").eq("status", "done").not("fb_id", "is", null).order("started_at", { ascending: false }).limit(SAMPLE),
    ads().gte("started_at", desde(7)),
    ads(),
    sb.from("bulk_jobs").select("id", { count: "exact", head: true }).in("status", [...ACTIVE_JOB]),
  ]);

  const vivas = (contas ?? []).filter((c) => !c.archived);
  const ativas = vivas.filter((c) => c.status === "ativa").length;
  const alertas = montarAlertas(conexoes ?? [], vivas);
  const serie = serieDiaria((perDay ?? []) as { day: string; level: string; n: number }[], 90);

  // taxa de aprovação: consulta o effective_status dos anúncios criados mais recentes, por conta, em lotes de 50
  const porConta = new Map<string, string[]>();
  for (const a of amostra ?? []) porConta.set(a.ad_account_id, [...(porConta.get(a.ad_account_id) ?? []), a.fb_id as string]);
  const statuses: string[] = [];
  await Promise.all([...porConta].map(async ([acc, ids]) => {
    const t = await accountToken(acc, me, false);
    if (typeof t === "string") return;
    for (let i = 0; i < ids.length; i += 50) {
      try {
        const r = await graph<Record<string, { effective_status?: string }>>(t.token, "", { params: { ids: ids.slice(i, i + 50).join(","), fields: "effective_status" }, appSecret: t.appSecret });
        statuses.push(...Object.values(r).map((o) => o.effective_status ?? "UNKNOWN"));
      } catch { /* sem amostra desta conta */ }
    }
  }));
  const taxa = approvalRate(statuses);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Contas ativas" icon={Wallet} value={<>{ativas} <span className="text-sm font-normal text-muted-foreground">/ {vivas.length}</span></>} />
        <Kpi highlight label="Produtividade" icon={TrendingUp} value={<>{semanaQ.count ?? 0} <span className="text-sm font-normal text-muted-foreground">/ {totalQ.count ?? 0}</span></>} hint="anúncios criados na semana / total" />
        <Kpi label="Taxa de aprovação" icon={ShieldCheck} value={taxa == null ? "—" : `${taxa}%`} hint={`${statuses.length} anúncios recentes do AdsForge`} />
        <Kpi label="Lotes na fila" icon={ListChecks} value={filaQ.count ?? 0} hint={<Link href="/fila" className="text-primary hover:underline">Abrir a fila</Link>} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><CreatedChart data={serie} /></div>

        <div className="space-y-4">
          {alertas.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-400">
              <CheckCircle2 className="size-5 shrink-0" />
              <p>Tudo certo! Nenhum alerta no momento.</p>
            </div>
          ) : (
            <section className={card}>
              <h2 className="mb-3 text-base font-semibold">Alertas</h2>
              <ul className="max-h-72 space-y-1 overflow-y-auto">{alertas.map((a) => <li key={a.k}><Link href={a.href} className="block rounded-lg bg-destructive/10 p-2 text-sm text-destructive hover:underline">{a.t}</Link></li>)}</ul>
            </section>
          )}

          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Atividade recente</h2>
              <Link href="/historico" className="flex items-center gap-1 text-sm font-medium hover:text-primary">Ver todas <ChevronRight className="size-4" /></Link>
            </div>
            {recentes?.length ? (
              <ul className="divide-y divide-white/8 text-sm">
                {recentes.map((r) => (
                  <li key={r.id} className="flex justify-between gap-2 py-2">
                    <span>{r.actor_name ? `${r.actor_name}: ` : ""}{actionLabel(r.action)} <span className="text-muted-foreground">{tipoLabel(r.target_type)}</span> {r.result === "erro" && <span className="text-destructive">(erro)</span>}</span>
                    <span className="shrink-0 text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma atividade recente</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
