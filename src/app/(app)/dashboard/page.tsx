import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconKey, IconRocket } from "@/components/icons/tabler-dashboard";
import { IconBan, IconBrandPagekit, IconChartBar, IconCheck, IconChevronRight, IconClock, IconCreditCard, IconLoader2, IconUsers, IconX } from "@/components/icons/tabler";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob } from "@/lib/bulk/queue";
import { accountsWithIssues, spDay, buildAlerts, dailyCounts } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { AutoRefresh } from "../fila/auto-refresh";
import { loadQueue } from "../fila/queue-data";
import { QueueView } from "../fila/queue-view";
import { CreatedChart } from "./chart";
import { Kpi } from "./kpi";
import { slotsCard, sumSlots, type SlotRow } from "./slots";

export const metadata: Metadata = { title: "Dashboard" };

// Figma card: radius 14, border, no shadow (elevation declared once)
const card = "flex flex-col gap-4 rounded-xl border border-border bg-card py-5";
const n = (x: number) => x.toLocaleString("pt-BR");

// job status in Recent Activity: icon + text in the status tone (partial counts as done; the failure shows in the count)
type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const STATUS_BADGE: Record<string, [Icon, string, string]> = {
  done: [IconCheck, "Concluída", "bg-success-soft text-success"],
  partial: [IconCheck, "Parcial", "bg-warning-soft text-warning"],
  running: [IconLoader2, "Publicando", "bg-info-soft text-info"],
  publishing: [IconLoader2, "Publicando", "bg-info-soft text-info"],
  queued: [IconClock, "Na fila", "bg-warning-soft text-warning"],
  failed: [IconX, "Falhou", "bg-destructive-soft text-destructive"],
  canceled: [IconBan, "Cancelada", "bg-muted text-muted-foreground"],
};
// icon for each notice, as in the reference (token, payment, failures)
const ALERT_ICON: Record<string, ReactNode> = { perfis: <IconKey className="size-4" />, contas: <IconCreditCard className="size-4" />, lotes: <IconX className="size-4" /> };

export default async function DashboardPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient();
  // eslint-disable-next-line react-hooks/purity -- server component: runs once per request
  const now = Date.now();
  const since = (d: number) => new Date(now - d * 86_400_000).toISOString();
  // São Paulo has had no daylight saving time since 2019: the day starts at 03:00 UTC
  const today = new Date(`${spDay(new Date(now))}T00:00:00-03:00`).toISOString();
  // items of jobs not in the trash
  const items = (level: "ad" | "campaign", status = "done") =>
    sb.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", level).eq("status", status);
  // PostgREST caps responses at ~1000 rows: fetch in pages (up to 20k rows); RLS limits to the pages the member can see
  const syncedPages = async () => {
    const out: SlotRow[] = [];
    for (let p = 0; p < 20; p++) {
      const { data } = await sb.from("pages").select("fb_page_id,blacklisted,ads_limit,ads_running,ads_volume_synced_at")
        .eq("blacklisted", false).not("ads_volume_synced_at", "is", null).order("id").range(p * 1000, p * 1000 + 999);
      out.push(...((data ?? []) as SlotRow[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    return out;
  };
  const [{ data: accounts }, { data: connections }, { data: perDay }, { data: recent }, campaignsToday, adsToday, campaignsThisWeek, okQ, failedQ, pages, failedJobs24hQ, { data: failedRows }, queue] = await Promise.all([
    sb.from("ad_accounts").select("id,status,payment_state,archived"),
    sb.from("connections").select("id,status"),
    sb.rpc("created_per_day", { p_days: 90 }),
    sb.from("bulk_jobs").select("id,name,status,total,done,failed,created_at,bulk_items(ad_accounts(name,nickname))")
      .is("deleted_at", null).neq("status", "draft").order("created_at", { ascending: false }).limit(5).limit(1, { referencedTable: "bulk_items" }),
    items("campaign").gte("started_at", today),
    items("ad").gte("started_at", today),
    items("campaign").gte("started_at", since(7)),
    items("ad"),
    items("ad", "failed"),
    syncedPages(),
    sb.from("bulk_jobs").select("id", { count: "exact", head: true }).is("deleted_at", null).gt("failed", 0).gte("created_at", since(1)),
    sb.from("bulk_items").select("started_at,bulk_jobs!inner(deleted_at)").is("bulk_jobs.deleted_at", null).eq("level", "ad").eq("status", "failed").gte("started_at", since(90)).limit(5000),
    loadQueue(me, sb),
  ]);

  const liveAccounts = (accounts ?? []).filter((c) => !c.archived);
  const activeCount = liveAccounts.filter((c) => c.status === "ativa").length;
  const withIssues = accountsWithIssues(liveAccounts);
  const alerts = buildAlerts(connections ?? [], liveAccounts, failedJobs24hQ.count ?? 0);
  const failuresByDay = new Map<string, number>();
  for (const f of failedRows ?? []) {
    if (!f.started_at) continue;
    const k = spDay(new Date(f.started_at));
    failuresByDay.set(k, (failuresByDay.get(k) ?? 0) + 1);
  }
  const series = dailyCounts((perDay ?? []) as { day: string; level: string; n: number }[], 90).map((d) => ({ ...d, falhas: failuresByDay.get(d.iso) ?? 0 }));
  // reference approval rate: success among processed ads (done and failed)
  const ok = okQ.count ?? 0, failed = failedQ.count ?? 0, processed = ok + failed;
  const rate = processed ? Math.round((ok / processed) * 100) : 0;
  const slots = slotsCard(sumSlots(pages));

  const kpis = (
    <div className="grid grid-cols-2 gap-3 md:gap-4 @4xl:grid-cols-4">
      <Kpi label="Contas ativas" icon={IconUsers} value={n(activeCount)} sub={liveAccounts.length ? `de ${n(liveAccounts.length)}` : undefined} alert={withIssues ? `${n(withIssues)} com problemas` : undefined} />
      <Kpi highlight label="Produtividade" icon={IconRocket} value={n(campaignsToday.count ?? 0)} sub={`${n(adsToday.count ?? 0)} ads`} trend={`${n(campaignsThisWeek.count ?? 0)} esta semana`} />
      <Kpi label="Taxa de aprovação" icon={IconChartBar} value={`${rate}%`} sub={processed ? `${n(processed)} proc.` : undefined} trend={failed ? `${n(failed)} ${failed === 1 ? "falha" : "falhas"}` : undefined} />
      <Kpi label="Slots de página" icon={IconBrandPagekit} value={slots.value} sub={slots.sub} trend={slots.trend} />
    </div>
  );
  const attention = alerts.length === 0 ? (
    <div className="flex items-center gap-3 rounded-xl border border-success/25 bg-success-soft px-4 py-4 md:px-6">
      <div className="flex size-8 items-center justify-center rounded-full bg-success/10"><IconCheck className="size-4 text-success" /></div>
      <span className="text-sm text-success">Tudo certo! Nenhum alerta no momento.</span>
    </div>
  ) : (
    <section className={card}>
      <h2 className="px-4 text-base font-semibold md:px-6">Atenção Necessária</h2>
      <div className="flex flex-col gap-2 px-4 md:px-6">
        {alerts.map((a) => (
          <Link key={a.k} href={a.href} className={cn("flex min-h-12 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring", a.tone === "erro" ? "bg-destructive-soft" : "bg-warning-soft")}>
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", a.tone === "erro" ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning")}>{ALERT_ICON[a.k]}</span>
            <span className="flex-1">{a.t}</span>
            <IconChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </section>
  );
  const activity = (
    <section className={card}>
      <div className="flex items-center justify-between px-4 md:px-6">
        <h2 className="text-base font-semibold">Atividade Recente</h2>
        <Link href="/fila" className="-mr-2 inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          Ver todas <IconChevronRight className="size-4" />
        </Link>
      </div>
      <div className="flex flex-col px-4 md:px-6">
        {recent?.length ? recent.map((j) => {
          const [BadgeIcon, label, color] = STATUS_BADGE[j.status] ?? STATUS_BADGE.canceled;
          const acc = (j.bulk_items as unknown as { ad_accounts: { name: string; nickname: string | null } | null }[] | null)?.[0]?.ad_accounts;
          const account = acc ? acc.nickname || acc.name : null;
          return (
            <Link key={j.id} href="/fila" className="-mx-2 flex items-center gap-3 rounded-md border-t border-border px-2 py-2.5 outline-none transition-colors first:border-t-0 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{j.name}</p>
                <p className="truncate text-[13px] text-muted-foreground">
                  {account && <>{account} · </>}{timeAgo(j.created_at, now)} · <span data-numeros className={cn(j.failed > 0 && "text-destructive")}>{j.done}/{j.total}</span>
                </p>
              </div>
              <span className={cn("inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium", color)}><BadgeIcon className={cn("size-3", BadgeIcon === IconLoader2 && "animate-spin")} />{label}</span>
            </Link>
          );
        }) : (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">Nenhuma atividade recente</div>
        )}
      </div>
    </section>
  );

  // the layout follows the width of the content area (container queries), not the window's:
  // mobile: alerts first (what people check away from the desktop), then numbers, activity and the chart;
  // ≥640: numbers and chart at full width and the two panels side by side; ≥1000: chart + side column; ≥2000: three columns
  return (
    <div className="@container flex flex-col gap-4 md:gap-6">
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 @[640px]:grid-cols-2 @[1000px]:grid-cols-[minmax(0,1fr)_340px] @[1400px]:grid-cols-[minmax(0,1fr)_400px] @[2000px]:grid-cols-[minmax(0,1fr)_420px_420px]">
        <div className="order-2 col-span-full @[640px]:order-1">{kpis}</div>
        <div className="order-4 flex self-stretch @[640px]:order-2 @[640px]:col-span-full @[1000px]:col-span-1 @[1000px]:row-span-2 @[2000px]:row-span-1"><CreatedChart data={series} /></div>
        <div className="order-1 @[640px]:order-3">{attention}</div>
        <div className="order-3 @[640px]:order-4">{activity}</div>
      </div>

      {/* embedded Processing Queue, as in the reference: the same component as the Queue page, 3 per page; hidden when there are no jobs */}
      <AutoRefresh active={hasActiveJob(queue.jobs)} />
      <QueueView embedded jobs={queue.queueJobs} openId={null} items={[]} canWrite={me.role !== "visualizador"} connections={queue.connections} now={queue.now} kpis={queue.kpis} />
    </div>
  );
}

// reference texts: "agora mesmo", "há 5 min", "há 3h", "há 2d"
function timeAgo(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  return m < 1 ? "agora mesmo" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.floor(m / 60)}h` : `há ${Math.floor(m / 1440)}d`;
}
