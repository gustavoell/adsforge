import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconKey, IconRocket } from "@/components/icons/tabler-dashboard";
import { IconBan, IconBrandPagekit, IconChartBar, IconCheck, IconChevronRight, IconClock, IconCreditCard, IconLoader2, IconUsers, IconX } from "@/components/icons/tabler";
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

// cartão do Figma: raio 14, borda, sem sombra (elevação declarada uma vez)
const card = "flex flex-col gap-4 rounded-xl border border-border bg-card py-5";
const n = (x: number) => x.toLocaleString("pt-BR");

// status do lote na Atividade Recente: ícone + texto no tom do status (parcial conta como concluído; a falha aparece na contagem)
type Icone = ComponentType<SVGProps<SVGSVGElement>>;
const SELO: Record<string, [Icone, string, string]> = {
  done: [IconCheck, "Concluída", "bg-success-soft text-success"],
  partial: [IconCheck, "Parcial", "bg-warning-soft text-warning"],
  running: [IconLoader2, "Publicando", "bg-info-soft text-info"],
  publishing: [IconLoader2, "Publicando", "bg-info-soft text-info"],
  queued: [IconClock, "Na fila", "bg-warning-soft text-warning"],
  failed: [IconX, "Falhou", "bg-destructive-soft text-destructive"],
  canceled: [IconBan, "Cancelada", "bg-muted text-muted-foreground"],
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

  const kpis = (
    <div className="grid grid-cols-2 gap-3 md:gap-4 @4xl:grid-cols-4">
      <Kpi label="Contas ativas" icon={IconUsers} value={n(ativas)} sub={vivas.length ? `de ${n(vivas.length)}` : undefined} alert={comProblema ? `${n(comProblema)} com problemas` : undefined} />
      <Kpi highlight label="Produtividade" icon={IconRocket} value={n(campHoje.count ?? 0)} sub={`${n(adsHoje.count ?? 0)} ads`} trend={`${n(campSemana.count ?? 0)} esta semana`} />
      <Kpi label="Taxa de aprovação" icon={IconChartBar} value={`${taxa}%`} sub={proc ? `${n(proc)} proc.` : undefined} trend={falhas ? `${n(falhas)} ${falhas === 1 ? "falha" : "falhas"}` : undefined} />
      <Kpi label="Slots de página" icon={IconBrandPagekit} value={slots.value} sub={slots.sub} trend={slots.trend} />
    </div>
  );
  const atencao = alertas.length === 0 ? (
    <div className="flex items-center gap-3 rounded-xl border border-success/25 bg-success-soft px-4 py-4 md:px-6">
      <div className="flex size-8 items-center justify-center rounded-full bg-success/10"><IconCheck className="size-4 text-success" /></div>
      <span className="text-sm text-success">Tudo certo! Nenhum alerta no momento.</span>
    </div>
  ) : (
    <section className={card}>
      <h2 className="px-4 text-base font-semibold md:px-6">Atenção Necessária</h2>
      <div className="flex flex-col gap-2 px-4 md:px-6">
        {alertas.map((a) => (
          <Link key={a.k} href={a.href} className={cn("flex min-h-12 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring", a.tom === "erro" ? "bg-destructive-soft" : "bg-warning-soft")}>
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", a.tom === "erro" ? "bg-destructive/10 text-destructive" : "bg-warning/10 text-warning")}>{ICONE_ALERTA[a.k]}</span>
            <span className="flex-1">{a.t}</span>
            <IconChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </section>
  );
  const atividade = (
    <section className={card}>
      <div className="flex items-center justify-between px-4 md:px-6">
        <h2 className="text-base font-semibold">Atividade Recente</h2>
        <Link href="/fila" className="-mr-2 inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          Ver todas <IconChevronRight className="size-4" />
        </Link>
      </div>
      <div className="flex flex-col px-4 md:px-6">
        {recentes?.length ? recentes.map((j) => {
          const [Selo, rotulo, cor] = SELO[j.status] ?? SELO.canceled;
          const acc = (j.bulk_items as unknown as { ad_accounts: { name: string; nickname: string | null } | null }[] | null)?.[0]?.ad_accounts;
          const conta = acc ? acc.nickname || acc.name : null;
          return (
            <Link key={j.id} href="/fila" className="-mx-2 flex items-center gap-3 rounded-md border-t border-border px-2 py-2.5 outline-none transition-colors first:border-t-0 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{j.name}</p>
                <p className="truncate text-[13px] text-muted-foreground">
                  {conta && <>{conta} · </>}{ha(j.created_at, agora)} · <span data-numeros className={cn(j.failed > 0 && "text-destructive")}>{j.done}/{j.total}</span>
                </p>
              </div>
              <span className={cn("inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium", cor)}><Selo className={cn("size-3", Selo === IconLoader2 && "animate-spin")} />{rotulo}</span>
            </Link>
          );
        }) : (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">Nenhuma atividade recente</div>
        )}
      </div>
    </section>
  );

  // a disposição segue a largura da área de conteúdo (container queries), não a da janela:
  // celular: alertas primeiro (é o que se acompanha fora do desktop), depois números, atividade e o gráfico;
  // ≥640: números e gráfico em largura cheia e os dois painéis lado a lado; ≥1000: gráfico + coluna lateral; ≥2000: três colunas
  return (
    <div className="@container flex flex-col gap-4 md:gap-6">
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 @[640px]:grid-cols-2 @[1000px]:grid-cols-[minmax(0,1fr)_340px] @[1400px]:grid-cols-[minmax(0,1fr)_400px] @[2000px]:grid-cols-[minmax(0,1fr)_420px_420px]">
        <div className="order-2 col-span-full @[640px]:order-1">{kpis}</div>
        <div className="order-4 flex self-stretch @[640px]:order-2 @[640px]:col-span-full @[1000px]:col-span-1 @[1000px]:row-span-2 @[2000px]:row-span-1"><CreatedChart data={serie} /></div>
        <div className="order-1 @[640px]:order-3">{atencao}</div>
        <div className="order-3 @[640px]:order-4">{atividade}</div>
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
