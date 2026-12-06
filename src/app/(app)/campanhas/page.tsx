import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { acao, ACOES, ehPeriodo, lanceLabel, PERIODO_PADRAO, PERIODOS, roasEValor, type Periodo } from "@/lib/campanhas";
import { noPayment } from "@/lib/contas";
import { accountToken } from "@/lib/meta/account-token";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { effectiveFilter, reviewReasons, type BudgetKind } from "@/lib/meta/manage";
import { fromMinorUnits } from "@/lib/meta/money";
import { createClient } from "@/lib/supabase/server";
import type { AccountOpt } from "../criar-campanha/types";
import { parseRange } from "./range";
import { CampanhasView, type Metricas, type Row } from "./table";

export const metadata: Metadata = { title: "Campanhas" };

const LEVELS = {
  campaign: { path: "campaigns", id: "campaign_id", fields: "name,status,effective_status,daily_budget,lifetime_budget,objective,bid_strategy" },
  adset: { path: "adsets", id: "adset_id", fields: "name,status,effective_status,daily_budget,lifetime_budget,bid_amount,bid_strategy,campaign{objective,daily_budget,lifetime_budget}" },
  ad: { path: "ads", id: "ad_id", fields: "name,status,effective_status,ad_review_feedback,creative{thumbnail_url},campaign{objective}" },
} as const;
type Level = keyof typeof LEVELS;
const INSIGHTS = "spend,impressions,reach,frequency,ctr,clicks,inline_link_clicks,cost_per_inline_link_click,unique_clicks,outbound_clicks,cost_per_outbound_click,actions,action_values,cost_per_action_type,purchase_roas";

type Obj = {
  id: string; name: string; status: string; effective_status: string; daily_budget?: string; lifetime_budget?: string; bid_amount?: string; bid_strategy?: string; objective?: string;
  campaign?: { objective?: string; daily_budget?: string; lifetime_budget?: string }; ad_review_feedback?: unknown; creative?: { thumbnail_url?: string };
};
type Acts = { action_type: string; value: string }[];
type Ins = Record<string, unknown> & { actions?: Acts; action_values?: Acts; cost_per_action_type?: Acts; purchase_roas?: Acts; outbound_clicks?: Acts; cost_per_outbound_click?: Acts };
const n = (v: unknown) => Number(v) || 0;
const ids = (s?: string) => (s ?? "").split(",").filter((x) => /^\d{5,25}$/.test(x)); // vai para o filtering da Graph API

function metricas(i: Ins | undefined, spend: number): Metricas {
  const a = i?.actions, c = i?.cost_per_action_type;
  const { roas, valor } = roasEValor(spend, i?.purchase_roas, i?.action_values);
  return {
    reach: n(i?.reach), ctr: n(i?.ctr), clicks: n(i?.clicks), linkClicks: n(i?.inline_link_clicks), cpcLink: n(i?.cost_per_inline_link_click), frequency: n(i?.frequency),
    uniqueClicks: n(i?.unique_clicks), outbound: acao(i?.outbound_clicks, ["outbound_click"]), cpOutbound: acao(i?.cost_per_outbound_click, ["outbound_click"]),
    pageView: acao(a, ACOES.pageView), cpPageView: acao(c, ACOES.pageView), viewContent: acao(a, ACOES.viewContent), cpViewContent: acao(c, ACOES.viewContent),
    addToCart: acao(a, ACOES.addToCart), cpAddToCart: acao(c, ACOES.addToCart), checkout: acao(a, ACOES.checkout), cpCheckout: acao(c, ACOES.checkout),
    paymentInfo: acao(a, ACOES.paymentInfo), cpPaymentInfo: acao(c, ACOES.paymentInfo), purchase: acao(a, ACOES.purchase), cpPurchase: acao(c, ACOES.purchase),
    purchaseValue: valor, roas, lead: acao(a, ACOES.lead), cpLead: acao(c, ACOES.lead),
  };
}

export default async function CampanhasPage({ searchParams }: { searchParams: Promise<{ aba?: string; contas?: string; account?: string; periodo?: string; de?: string; ate?: string; campanhas?: string; conjuntos?: string }> }) {
  await connection(); // dados por requisição
  const sp = await searchParams;
  const level: Level = sp.aba && sp.aba in LEVELS ? (sp.aba as Level) : "campaign";
  const periodo: Periodo = ehPeriodo(sp.periodo) ? sp.periodo : PERIODO_PADRAO;
  const range = parseRange(sp.de, sp.ate);
  const me = await requireMember();
  const sb = await createClient(); // RLS: só as contas que o membro pode ver
  const { data: accts } = await sb.from("ad_accounts").select("id,name,nickname,currency,fb_account_id,connection_id,status,timezone,payment_state,last_sync_at").eq("archived", false).not("connection_id", "is", null).order("name");
  // mesmo formato do seletor do assistente; aqui só lê, então nenhuma conta fica bloqueada (como allowBlockedAccounts da referência)
  const contas: AccountOpt[] = (accts ?? []).map((a) => ({
    id: a.id, name: a.nickname || a.name, currency: a.currency, fbId: a.fb_account_id, connectionId: a.connection_id, block: null,
    status: a.status, timezone: a.timezone, noPayment: noPayment(a.payment_state, a.last_sync_at), lastSyncAt: a.last_sync_at,
  }));
  // ?account= é o link da referência ("Ver campanhas criadas"); ?contas= o do AdsForge
  const pedidas = new Set(`${sp.contas ?? ""},${sp.account ?? ""}`.split(",").filter(Boolean));
  const alvo = contas.filter((a) => pedidas.has(a.id) && canView(me.role, a.id, me.allowedAccountIds));
  const selecionadas = alvo.map((a) => a.id);
  const campanhas = ids(sp.campanhas);
  const conjuntos = ids(sp.conjuntos);

  const { data: dups } = await sb.from("activity_log").select("id,actor_name,target_id,result,created_at,detail").eq("action", "campanha.duplicar").order("created_at", { ascending: false }).limit(20);
  const duplicacoes = (dups ?? []).map((d) => {
    const det = (d.detail ?? {}) as { accountId?: string; error?: string };
    return { id: d.id as string, quem: (d.actor_name as string | null) ?? "—", alvo: (d.target_id as string | null) ?? "", conta: contas.find((c) => c.id === det.accountId)?.name ?? "", ok: d.result === "ok", erro: det.error ?? "", quando: d.created_at as string };
  });

  const L = LEVELS[level];
  const errors: string[] = [];
  const rows: Row[] = [];
  const totals = { campaign: 0, adset: 0, ad: 0 };
  // sem conta escolhida a referência não busca nada: 0 campanhas • 0 conjuntos • 0 anúncios
  await Promise.all(alvo.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void errors.push(`${c.name}: ${t}`);
    const cur = t.currency;
    if (!cur) return void errors.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Perfis Facebook.`);
    const fb = t.fb.replace(/^act_/, "");
    const act = `act_${fb}`;
    // escolha na aba anterior filtra a seguinte: campanhas -> conjuntos/anúncios, conjuntos -> anúncios
    const pai = (l: Level) => (l === "ad" && conjuntos.length ? [{ field: "adset.id", operator: "IN", value: conjuntos }] : l !== "campaign" && campanhas.length ? [{ field: "campaign.id", operator: "IN", value: campanhas }] : []);
    const filtering = (l: Level) => [{ field: "effective_status", operator: "IN", value: effectiveFilter(l) }, ...pai(l)];
    // contagem barata dos níveis (limit 0 + summary); falha aqui só zera o contador
    const count = (l: Level) => graph<{ summary?: { total_count?: number } }>(t.token, `${act}/${LEVELS[l].path}`, { params: { limit: 0, summary: "total_count", filtering: filtering(l) }, appSecret: t.appSecret, proxy: t.proxy })
      .then((r) => r.summary?.total_count ?? 0).catch(() => 0);
    try {
      const [objs, ins, ...others] = await Promise.all([
        graphPaged<Obj>(t.token, `${act}/${L.path}`, { fields: L.fields, limit: 200, filtering: filtering(level) }, { appSecret: t.appSecret, proxy: t.proxy }),
        graphPaged<Ins>(t.token, `${act}/insights`, { level, fields: `${L.id},${INSIGHTS}`, filtering: pai(level), ...(range ? { time_range: range } : { date_preset: PERIODOS[periodo].preset }), limit: 500 }, { appSecret: t.appSecret, proxy: t.proxy }),
        ...(Object.keys(LEVELS) as Level[]).filter((l) => l !== level).map(count),
      ]);
      (Object.keys(LEVELS) as Level[]).filter((l) => l !== level).forEach((l, i) => { totals[l] += others[i]; });
      totals[level] += objs.length;
      const byId = new Map(ins.map((i) => [i[L.id] as string, i]));
      const podeAgir = canAct(me.role, c.id, me.allowedAccountIds);
      for (const o of objs) {
        const i = byId.get(o.id);
        const spend = n(i?.spend);
        const kind: BudgetKind | null = n(o.daily_budget) > 0 ? "daily" : n(o.lifetime_budget) > 0 ? "lifetime" : null;
        const cbo = n(o.campaign?.daily_budget) > 0 || n(o.campaign?.lifetime_budget) > 0;
        const label = lanceLabel(o.bid_strategy);
        rows.push({
          id: o.id, accountId: c.id, fbAccount: fb, accountName: c.name, currency: cur, name: o.name, status: o.status, effective: o.effective_status, canAct: podeAgir,
          objective: o.objective ?? null, thumb: o.creative?.thumbnail_url ?? null,
          budgetKind: kind, budgetAmount: kind ? fromMinorUnits(n(kind === "daily" ? o.daily_budget : o.lifetime_budget), cur) : 0,
          budgetInherited: kind ? "" : level === "adset" && cbo ? "Campanha" : level === "campaign" ? "Conjuntos" : "",
          // texto do lance como a referência mostra fora da edição: valor (ou "Automático") em cima, estratégia embaixo
          bidMain: n(o.bid_amount) > 0 ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: cur }).format(fromMinorUnits(n(o.bid_amount), cur)) : o.bid_strategy === "LOWEST_COST_WITHOUT_CAP" ? "Automático" : "",
          bidSub: label || (level === "adset" && cbo ? "Herdada da campanha" : ""),
          spend, impressions: n(i?.impressions), m: metricas(i, spend),
          reasons: o.effective_status === "DISAPPROVED" ? reviewReasons(o.ad_review_feedback) : [],
        });
      }
    } catch (e) {
      errors.push(`${c.name}: ${e instanceof MetaError ? (e.kind === "auth" ? "perfil expirado; reconecte em Perfis Facebook." : e.userMessage) : "falha ao buscar na Meta."}`);
    }
  }));
  rows.sort((a, b) => b.spend - a.spend);

  return (
    <CampanhasView
      rows={rows} level={level} periodo={periodo} range={range} duplicacoes={duplicacoes} contas={contas} selecionadas={selecionadas} totals={totals} errors={errors}
      campanhas={campanhas} conjuntos={conjuntos} semParams={!sp.contas && !sp.account && !sp.periodo && !sp.aba && !sp.de}
    />
  );
}
