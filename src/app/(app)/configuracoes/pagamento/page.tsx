import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode, SVGProps } from "react";
import { IconBolt, IconCalendar, IconChevronDown, IconCopy, IconCreditCard, IconExternalLink, IconLayoutGrid, IconPackage, IconPhoto, IconPlus, IconRefresh, IconShoppingBag, IconSparkles } from "@/components/icons/tabler";
import { IconActivity, IconArrowUpRight, IconBox, IconEyeOff, IconGauge } from "@/components/icons/tabler-configuracoes";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { AvisoIndisponivel, ChaveDesligada, Desligado } from "../indisponiveis";
import { historicoMensal, larguraBarra, MESES } from "./historico";

export const metadata: Metadata = { title: "Pagamento" };

type Icone = (p: SVGProps<SVGSVGElement>) => ReactNode;

// recursos legítimos que existem: links de navegação de verdade
const GRANDES: [string, string, Icone][] = [
  ["Publicação em Massa", "/criar-campanha", IconBox],
  ["Modo Catálogo", "/catalogo", IconShoppingBag],
  ["Contas de Anúncio", "/contas", IconGauge],
  ["Biblioteca de Mídia", "/midia", IconPhoto],
];
// os da referência que servem para driblar a Meta: só no visual
const PEQUENOS: [string, Icone][] = [["Auto Reaprovação", IconRefresh], ["Anti-Spy", IconEyeOff], ["Anti-Clone", IconCopy], ["Pools de Fanpages", IconLayoutGrid]];


// Financeiro da referência (/settings/billing): no AdsForge não há plano nem cobrança, então a tela é só visual,
// menos o Histórico de Uso, que mostra os anúncios criados de verdade (bulk_items, pelo RLS do usuário)
export default async function PagamentoPage() {
  await requireMember();
  const sb = await createClient();
  // 367 dias cobrem o 1º dia do mês mais antigo da janela; só o nível "ad" para não passar do limite de linhas
  const { data: porDia } = await sb.rpc("created_per_day", { p_days: 367 }).eq("level", "ad");
  const historico = historicoMensal((porDia ?? []) as { day: string; level: string; n: number }[]);
  const maior = Math.max(...historico.map((m) => m.n), 1);
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <AvisoIndisponivel motivo="O AdsForge é uma ferramenta interna: não tem plano, cobrança, créditos nem faturas." />

      <div className="@container rounded-xl border border-border/50 bg-card p-6 text-card-foreground shadow-sm">
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Plano</p>
        <h2 className="mt-1 text-2xl font-bold">—</h2>
        <p className="mt-0.5 text-lg font-semibold text-primary">—</p>
        <p className="mt-1 text-sm text-muted-foreground">Próxima fatura em —</p>
        <div className="my-5 h-px w-full bg-border" />
        <p className="text-sm font-medium">Benefícios</p>
        <p className="mt-2 text-sm text-muted-foreground">—</p>
        <div className="mt-5 flex items-center justify-between text-sm"><span className="font-medium">Uso do plano</span><span className="text-muted-foreground tabular-nums">— / — ads</span></div>
        <div className="mt-2 h-2 w-full rounded-full bg-primary/20" />
        <p className="mt-2 text-xs text-muted-foreground">Reinicia em — dias</p>
        <div className="mt-4 flex items-center gap-6 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><IconCalendar className="size-3.5" />Membro desde —</span>
          <span className="flex items-center gap-1.5"><IconActivity className="size-3.5" />— ads criados no total</span>
        </div>
        <Desligado className="mt-4">
          <button type="button" disabled aria-disabled className="flex items-center gap-1 text-sm font-medium text-primary opacity-50">Ver mais detalhes <IconChevronDown className="size-4" /></button>
        </Desligado>
      </div>

      <section className="@container rounded-xl border border-border/50 bg-card p-5 shadow-sm sm:p-6">
        <h3 className="text-base font-semibold">Recursos do AdsForge</h3>
        <div className="mt-3.5 space-y-3">
          <ul className="grid grid-cols-1 gap-3 @xs:grid-cols-2 @3xl:grid-cols-4">
            {GRANDES.map(([nome, href, Icon]) => (
              <li key={href} className="flex min-w-0">
                <Link href={href} className="group relative flex min-h-[124px] w-full min-w-0 flex-col items-start justify-between gap-3 rounded-xl border border-border/50 bg-muted/40 p-4 text-foreground outline-none transition-[border-color,box-shadow] hover:border-primary hover:shadow-md focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/30">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary"><Icon className="size-5" /></span>
                  <span className="min-w-0 break-words text-[15px] leading-tight font-semibold">{nome}</span>
                  <IconArrowUpRight className="pointer-events-none absolute top-2.5 right-2.5 size-3.5 text-primary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
          <ul className="grid grid-cols-1 gap-3 @xs:grid-cols-2 @3xl:grid-cols-4">
            {PEQUENOS.map(([nome, Icon]) => (
              <li key={nome} title={INDISPONIVEL} className="relative flex min-h-[58px] min-w-0 cursor-not-allowed items-center gap-3 rounded-xl border border-border/50 bg-card px-3.5 py-2.5 opacity-60">
                <span className="flex size-[30px] shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" /></span>
                <span className="min-w-0 flex-1 break-words text-[13.5px] leading-tight font-medium">{nome}</span>
                {/* no canto, como a seta da referência: fora do fluxo, para o item manter os 58 px */}
                <SeloIndisponivel className="absolute -top-2 right-2" />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="@container rounded-xl border border-[#8b5cf6]/20 bg-gradient-to-br from-[#8b5cf6]/[0.03] to-[#8b5cf6]/[0.06] p-5 opacity-75 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-gray-400 to-gray-500 text-white"><IconBolt className="size-4" /></span>
          <h3 className="text-base font-semibold">Créditos Extras</h3>
          <SeloIndisponivel />
        </div>
        <p className="mt-4 rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm text-muted-foreground">Créditos e compras não existem no AdsForge.</p>
        <div className="mt-4 grid gap-3 opacity-40 @md:grid-cols-2 @xl:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="cursor-not-allowed rounded-xl border border-border/60 bg-card p-3.5">
              <p className="flex items-center gap-2 text-sm font-semibold"><IconPackage className="size-4" />Pacote</p>
              <p className="mt-1 text-[11px] text-muted-foreground">+ — anúncios</p>
              <p className="mt-3 text-xl font-bold">—</p>
              <p className="text-[10px] text-muted-foreground">— por anúncio</p>
              <Button className="mt-3 h-8 w-full" disabled aria-disabled>Comprar <IconPlus className="size-3.5" /></Button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5">
          <span className="flex items-center gap-2 text-sm"><IconSparkles className="size-4 text-muted-foreground" />Comprar automaticamente ao atingir o limite</span>
          <ChaveDesligada label="Comprar automaticamente ao atingir o limite" />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Vazio icon={IconCreditCard} titulo="Formas de Pagamento" vazio="Nenhuma forma de pagamento.">
          <Button variant="outline" className="h-8 w-full" disabled aria-disabled>Gerenciar formas de pagamento <IconExternalLink className="size-3.5" /></Button>
        </Vazio>
        <Vazio icon={IconCalendar} titulo="Histórico de Faturas" vazio="Nenhuma fatura.">
          <Button variant="ghost" className="h-8 w-full text-xs" disabled aria-disabled>Ver todas as faturas</Button>
        </Vazio>
      </div>

      <section className="flex flex-col rounded-xl border border-border/50 bg-card py-6 text-card-foreground shadow-sm">
        <div className="p-6">
          <h3 className="mb-4 flex items-center gap-2 text-base font-semibold"><IconCalendar className="size-5 text-muted-foreground" />Histórico de Uso</h3>
          <ul className="space-y-2">
            {historico.map((m) => (
              <li key={`${m.ano}-${m.mes}`} className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{MESES[m.mes - 1]} {m.ano}</span>
                <div className="relative h-5 flex-1 overflow-hidden rounded bg-muted/50">
                  <div className="h-full rounded bg-primary/70 transition-all" style={{ width: `${larguraBarra(m.n, maior)}%` }} />
                </div>
                <span className="w-10 text-right text-xs font-medium tabular-nums">{m.n.toLocaleString("pt-BR")}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted-foreground">Anúncios criados pelo AdsForge em cada mês, nos últimos 12 meses.</p>
        </div>
      </section>

      <p className="flex items-center justify-center gap-3 pb-4 text-xs text-muted-foreground">
        Precisa de ajuda? <Link href="/ajuda" className="font-medium text-primary hover:underline">Abrir a Central de Ajuda</Link>
      </p>
    </div>
  );
}

function Vazio({ icon: Icon, titulo, vazio, children }: { icon: Icone; titulo: string; vazio: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-6 text-card-foreground opacity-75 shadow-sm">
      <h3 className="flex items-center gap-2 font-semibold"><Icon className="size-5 text-muted-foreground" />{titulo}<SeloIndisponivel /></h3>
      <p className="text-sm text-muted-foreground">{vazio}</p>
      <Desligado className="w-full">{children}</Desligado>
    </section>
  );
}
