import Link from "next/link";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graph } from "@/lib/meta/client";
import { approvalRate } from "@/lib/meta/manage";
import { actionLabel, tipoLabel } from "@/lib/labels";
import { createClient } from "@/lib/supabase/server";
import { CreatedChart, type Day } from "./chart";

const SAMPLE = 100; // anúncios mais recentes consultados na Meta para a taxa de aprovação
const card = "rounded-xl border p-4";

export default async function DashboardPage() {
  const me = await requireMember();
  const sb = await createClient();
  const [{ data: contas }, { data: conexoes }, { data: perDay }, { data: recentes }, { data: ads }] = await Promise.all([
    sb.from("ad_accounts").select("id,name,nickname,status,payment_state,archived,fb_account_id,connection_id"),
    sb.from("connections").select("id,name,status,last_error"),
    sb.rpc("created_per_day", { p_days: 90 }),
    sb.from("activity_log").select("id,action,target_type,result,created_at,actor_name").order("created_at", { ascending: false }).limit(8),
    sb.from("bulk_items").select("fb_id,ad_account_id").eq("level", "ad").eq("status", "done").not("fb_id", "is", null).order("started_at", { ascending: false }).limit(SAMPLE),
  ]);

  const vivas = (contas ?? []).filter((c) => !c.archived);
  const ativas = vivas.filter((c) => c.status === "ativa").length;
  const alertas = [
    ...(conexoes ?? []).filter((c) => c.status !== "ok").map((c) => ({ k: `c${c.id}`, t: `Conexão “${c.name}” ${c.status === "expired" ? "vencida" : "com erro"}${c.last_error ? `: ${c.last_error}` : ""}`, href: "/conexoes" })),
    ...vivas.filter((c) => c.status !== "ativa").map((c) => ({ k: `a${c.id}`, t: `Conta “${c.nickname || c.name}”: ${!c.status || /^\d+$/.test(c.status) ? "situação irregular" : c.status}${c.payment_state ? ` (${c.payment_state})` : ""}`, href: "/contas" })),
  ];

  // dia (yyyy-mm-dd) -> campanhas/anúncios criados; janelas 7/30/90 somam os últimos N dias
  const rows = (perDay ?? []) as { day: string; level: string; n: number }[];
  const since = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
  const sum = (d: number, level: string) => rows.filter((r) => r.level === level && r.day >= since(d)).reduce((s, r) => s + Number(r.n), 0);
  const chart: Day[] = Array.from({ length: 30 }, (_, k) => {
    const dia = since(29 - k);
    const n = (level: string) => rows.filter((r) => r.day === dia && r.level === level).reduce((s, r) => s + Number(r.n), 0);
    return { dia: `${dia.slice(8)}/${dia.slice(5, 7)}`, campanhas: n("campaign"), anuncios: n("ad") };
  });

  // taxa de aprovação: consulta o effective_status dos anúncios criados mais recentes, por conta, em lotes de 50
  const porConta = new Map<string, string[]>();
  for (const a of ads ?? []) porConta.set(a.ad_account_id, [...(porConta.get(a.ad_account_id) ?? []), a.fb_id as string]);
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
    <div className="max-w-5xl space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={card}><p className="text-sm text-muted-foreground">Contas ativas</p><p className="text-2xl font-semibold">{ativas} <span className="text-base font-normal text-muted-foreground">de {vivas.length}</span></p></div>
        {[7, 30, 90].map((d) => (
          <div key={d} className={card}>
            <p className="text-sm text-muted-foreground">Criados em {d} dias</p>
            <p className="text-2xl font-semibold">{sum(d, "campaign")} <span className="text-base font-normal text-muted-foreground">campanhas</span></p>
            <p className="text-sm text-muted-foreground">{sum(d, "ad")} anúncios</p>
          </div>
        ))}
        <div className={card}><p className="text-sm text-muted-foreground">Taxa de aprovação</p><p className="text-2xl font-semibold">{taxa == null ? "—" : `${taxa}%`}</p><p className="text-xs text-muted-foreground">{statuses.length} anúncios recentes do AdsForge</p></div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Alertas</h2>
        {alertas.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum alerta.</p> : (
          <ul className="space-y-1">{alertas.map((a) => <li key={a.k}><Link href={a.href} className="block rounded-lg bg-destructive/10 p-2 text-sm text-destructive hover:underline">{a.t}</Link></li>)}</ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Criados por dia (30 dias)</h2>
        <div className={card}><CreatedChart data={chart} /></div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Atividade recente</h2>
        <ul className="divide-y rounded-xl border text-sm">
          {(recentes ?? []).map((r) => (
            <li key={r.id} className="flex justify-between gap-2 px-3 py-2">
              <span>{r.actor_name ? `${r.actor_name}: ` : ""}{actionLabel(r.action)} <span className="text-muted-foreground">{tipoLabel(r.target_type)}</span> {r.result === "erro" && <span className="text-destructive">(erro)</span>}</span>
              <span className="text-muted-foreground">{new Date(r.created_at).toLocaleString("pt-BR")}</span>
            </li>
          ))}
          {!recentes?.length && <li className="px-3 py-2 text-muted-foreground">Sem atividade ainda.</li>}
        </ul>
        <Link href="/historico" className="text-sm text-primary hover:underline">Ver histórico completo</Link>
      </section>
    </div>
  );
}
