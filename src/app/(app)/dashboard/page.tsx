import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconKey, IconRocket } from "@/components/icons/tabler-dashboard";
import { IconAlertTriangle, IconBan, IconBrandPagekit, IconChartBar, IconCheck, IconChevronRight, IconClock, IconCreditCard, IconLoader2, IconUsers, IconX } from "@/components/icons/tabler";
import { requireMember } from "@/lib/auth/require-member";
import { hasActiveJob } from "@/lib/bulk/queue";
import { contasComProblema, diaSP, montarAlertas, serieDiaria } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { AutoRefresh } from "../fila/auto-refresh";
import { carregarFila } from "../fila/dados";
import { FilaView } from "../fila/fila-view";
import { CreatedChart } from "./chart";
import { Kpi } from "./kpi";
import { cartaoSlots, somarSlots, type LinhaSlots } from "./slots";

export const metadata: Metadata = { title: "Dashboard" };

// cartão no padrão da referência (shadcn Card): py-6, gap-6, sombra sm; cabeçalho e conteúdo com px-6
const card = "flex flex-col gap-6 rounded-[14px] border border-border bg-card py-6 shadow-sm";
const n = (x: number) => x.toLocaleString("pt-BR");

// selo do lote na Atividade Recente, pelos estados da referência (parcial conta como concluído; a falha aparece na contagem)
type Icone = ComponentType<SVGProps<SVGSVGElement>>;
const SELO: Record<string, [Icone, string]> = {
  done: [IconCheck, "border-[#4ade80]/30 bg-[#4ade80]/10 text-[#4ade80]"],
  partial: [IconCheck, "border-[#4ade80]/30 bg-[#4ade80]/10 text-[#4ade80]"],
  running: [IconLoader2, "border-primary/30 bg-primary/10 text-primary"],
  publishing: [IconLoader2, "border-primary/30 bg-primary/10 text-primary"],
  queued: [IconClock, "border-amber-400/30 bg-amber-400/10 text-amber-400"],
  failed: [IconX, "border-destructive/30 bg-destructive/10 text-destructive"],
  canceled: [IconBan, "border-muted bg-muted text-muted-foreground"],
};
// ícone de cada aviso, como na referência (token, pagamento, falhas)
const ICONE_ALERTA: Record<string, ReactNode> = { perfis: <IconKey className="size-4" />, contas: <IconCreditCard className="size-4" />, lotes: <IconX className="size-4" /> };

export default async function DashboardPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient();
  // eslint-disable-next-line react-hooks/purity -- componente de servidor: roda uma vez por requisição
  const agora = Date.now();
  const desde = (d: number) => new Date(agora - d * 86_400_000).toISOString();
  // São Paulo não tem horário de verão desde 2019: o dia começa às 03h UTC
  const hoje = new Date(`${diaSP(new Date(agora))}T00:00:00-03:00`).toISOString();
  // itens de lotes fora da lixeira
  const itens = (level: "ad" | "campaign", status = "done") =>
    sb.from("bulk_items").select("id,bulk_jobs!inner(deleted_at)", { count: "exact", head: true }).is("bulk_jobs.deleted_at", null).eq("level", level).eq("status", status);
  // o PostgREST corta em ~1000 linhas por resposta: busca em páginas (até 20 mil linhas); a RLS limita às páginas que o membro vê
  const paginasSincronizadas = async () => {
    const out: LinhaSlots[] = [];
    for (let p = 0; p < 20; p++) {
      const { data } = await sb.from("pages").select("fb_page_id,blacklisted,ads_limit,ads_running,ads_volume_synced_at")
        .eq("blacklisted", false).not("ads_volume_synced_at", "is", null).order("id").range(p * 1000, p * 1000 + 999);
      out.push(...((data ?? []) as LinhaSlots[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    return out;
  };
  const [{ data: contas }, { data: conexoes }, { data: perDay }, { data: recentes }, campHoje, adsHoje, campSemana, okQ, falhaQ, paginas, falhos24hQ, { data: falhasRows }, fila] = await Promise.all([
    sb.from("ad_accounts").select("id,status,payment_state,archived"),
    sb.from("connections").select("id,status"),
    sb.rpc("created_per_day", { p_days: 90 }),
    sb.from("bulk_jobs").select("id,name,status,total,done,failed,created_at,bulk_items(ad_accounts(name,nickname))")
      .is("deleted_at", null).neq("status", "draft").order("created_at", { ascending: false }).limit(5).limit(1, { referencedTable: "bulk_items" }),
    itens("campaign").gte("started_at", hoje),
    itens("ad").gte("started_at", hoje),
    itens("campaign").gte("started_at", desde(7)),
    itens("ad"),
    itens("ad", "failed"),
    paginasSincronizadas(),
    sb.from("bulk_jobs").select("id", { count: "exact", head: true }).is("deleted_at", null).gt("failed", 0).gte("created_at", desde(1)),
    sb.from("bulk_items").select("started_at,bulk_jobs!inner(deleted_at)").is("bulk_jobs.deleted_at", null).eq("level", "ad").eq("status", "failed").gte("started_at", desde(90)).limit(5000),
    carregarFila(me, sb),
  ]);

  const vivas = (contas ?? []).filter((c) => !c.archived);
  const ativas = vivas.filter((c) => c.status === "ativa").length;
  const comProblema = contasComProblema(vivas);
  const alertas = montarAlertas(conexoes ?? [], vivas, falhos24hQ.count ?? 0);
  const falhasPorDia = new Map<string, number>();
  for (const f of falhasRows ?? []) {
    if (!f.started_at) continue;
    const k = diaSP(new Date(f.started_at));
    falhasPorDia.set(k, (falhasPorDia.get(k) ?? 0) + 1);
  }
  const serie = serieDiaria((perDay ?? []) as { day: string; level: string; n: number }[], 90).map((d) => ({ ...d, falhas: falhasPorDia.get(d.iso) ?? 0 }));
  // taxa de aprovação da referência: sucesso dos anúncios processados (concluídos e com falha)
  const ok = okQ.count ?? 0, falhas = falhaQ.count ?? 0, proc = ok + falhas;
  const taxa = proc ? Math.round((ok / proc) * 100) : 0;
  const slots = cartaoSlots(somarSlots(paginas));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Kpi label="Contas ativas" icon={IconUsers} value={n(ativas)} sub={vivas.length ? `/ ${n(vivas.length)}` : undefined} alert={comProblema ? `${n(comProblema)} com problemas` : undefined} />
        <Kpi highlight label="Produtividade" icon={IconRocket} value={n(campHoje.count ?? 0)} sub={`${n(adsHoje.count ?? 0)} ads`} trend={`${n(campSemana.count ?? 0)} esta semana`} />
        <Kpi label="Taxa de aprovação" icon={IconChartBar} value={`${taxa}%`} sub={proc ? `${n(proc)} proc.` : undefined} trend={falhas ? `${n(falhas)} ${falhas === 1 ? "falha" : "falhas"}` : undefined} />
        <Kpi label="Slots de página" icon={IconBrandPagekit} value={slots.value} sub={slots.sub} trend={slots.trend} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="flex lg:col-span-2"><CreatedChart data={serie} /></div>

        <div className="flex flex-col gap-4">
          {alertas.length === 0 ? (
            <div className="rounded-[14px] border border-[rgb(75_220_130/0.2)] bg-[rgb(78_216_137/0.05)] py-6 shadow-sm">
              <div className="flex items-center gap-3 px-6 py-4">
                <div className="flex size-8 items-center justify-center rounded-full bg-[rgb(78_226_128/0.1)]"><IconCheck className="size-4 text-[#4ade80]" /></div>
                <span className="text-sm text-[#4ade80]">Tudo certo! Nenhum alerta no momento.</span>
              </div>
            </div>
          ) : (
            <section className={card}>
              <h2 className="flex items-center gap-2 px-6 pb-3 text-base font-semibold"><IconAlertTriangle className="size-4 text-amber-400" />Atenção Necessária</h2>
              <div className="space-y-2 px-6">
                {alertas.map((a) => (
                  <Link key={a.k} href={a.href} className={cn("flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50", a.tom === "erro" ? "border-destructive/30 bg-destructive/5" : "border-amber-400/30 bg-amber-400/5")}>
                    <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", a.tom === "erro" ? "bg-destructive/10 text-destructive" : "bg-amber-400/10 text-amber-400")}>{ICONE_ALERTA[a.k]}</div>
                    <span className="flex-1 text-sm">{a.t}</span>
                    <IconAlertTriangle className={cn("size-4 shrink-0", a.tom === "erro" ? "text-destructive" : "text-amber-400")} />
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section className={card}>
            <div className="flex items-center justify-between px-6 pb-3">
              <h2 className="text-base font-semibold">Atividade Recente</h2>
              <Link href="/fila" className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium outline-none transition-[color,box-shadow] hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/50">
                Ver todas <IconChevronRight className="ml-1 size-4" />
              </Link>
            </div>
            <div className="space-y-2 px-6">
              {recentes?.length ? recentes.map((j) => {
                const [Selo, cor] = SELO[j.status] ?? SELO.canceled;
                const acc = (j.bulk_items as unknown as { ad_accounts: { name: string; nickname: string | null } | null }[] | null)?.[0]?.ad_accounts;
                const conta = acc ? acc.nickname || acc.name : null;
                return (
                  <Link key={j.id} href="/fila" className="flex flex-col gap-1.5 rounded-lg border border-border p-3 transition-colors hover:bg-muted/50">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border", cor)}><Selo className={cn("size-3.5", Selo === IconLoader2 && "animate-spin")} /></span>
                      <span>{ha(j.created_at, agora)}</span>
                      <IconChevronRight className="ml-auto size-4 shrink-0" />
                    </div>
                    <p className="min-w-0 break-words text-sm leading-snug font-medium">{j.name}</p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {conta && <><span className="min-w-0 break-words">{conta}</span><span aria-hidden="true">•</span></>}
                      <span className={cn(j.failed > 0 && "text-destructive")}>{j.done}/{j.total} itens</span>
                    </div>
                  </Link>
                );
              }) : (
                <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">Nenhuma atividade recente</div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Fila de Processamento embutida, como na referência: o mesmo componente da página Fila, 3 por página; some sem lotes */}
      <AutoRefresh active={hasActiveJob(fila.jobs)} />
      <FilaView embutida jobs={fila.lotes} openId={null} items={[]} canWrite={me.role !== "visualizador"} connections={fila.connections} now={fila.now} kpis={fila.kpis} />
    </div>
  );
}

// textos da referência: "agora mesmo", "há 5 min", "há 3h", "há 2d"
function ha(iso: string, agora: number) {
  const m = Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60_000));
  return m < 1 ? "agora mesmo" : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.floor(m / 60)}h` : `há ${Math.floor(m / 1440)}d`;
}
