import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { lanceLabel } from "@/lib/campanhas";
import { accountToken } from "@/lib/meta/account-token";
import { graph, graphPaged, MetaError } from "@/lib/meta/client";
import { effectiveFilter, PERIODS, periodPreset, resultsOf, reviewReasons, type BudgetKind, type Period } from "@/lib/meta/manage";
import { fromMinorUnits } from "@/lib/meta/money";
import { formatMinor } from "@/lib/naming";
import { createClient } from "@/lib/supabase/server";
import { parseRange } from "./range";
import { CampanhasView, type Row } from "./table";

export const metadata: Metadata = { title: "Campanhas" };

const LEVELS = {
  campaign: { path: "campaigns", id: "campaign_id", fields: "name,status,effective_status,daily_budget,lifetime_budget,objective,bid_strategy" },
  adset: { path: "adsets", id: "adset_id", fields: "name,status,effective_status,daily_budget,lifetime_budget,bid_amount,bid_strategy,campaign{objective}" },
  ad: { path: "ads", id: "ad_id", fields: "name,status,effective_status,ad_review_feedback,campaign{objective}" },
} as const;
type Level = keyof typeof LEVELS;
const MAX_ACCOUNTS = 15; // shortcut: uma chamada de lista + uma de insights por conta; acima disso, filtre por conta

type Obj = { id: string; name: string; status: string; effective_status: string; daily_budget?: string; lifetime_budget?: string; bid_amount?: string; bid_strategy?: string; objective?: string; campaign?: { objective?: string }; ad_review_feedback?: unknown };
type Act = { action_type: string; value: string }[];
type Ins = { spend?: string; impressions?: string; reach?: string; frequency?: string; ctr?: string; cpc?: string; clicks?: string; inline_link_clicks?: string; actions?: Act } & Record<string, unknown>;
const n = (v: unknown) => Number(v) || 0;

export default async function CampanhasPage({ searchParams }: { searchParams: Promise<{ aba?: string; contas?: string; periodo?: string; de?: string; ate?: string }> }) {
  await connection(); // dados por requisição
  const sp = await searchParams;
  const level: Level = sp.aba && sp.aba in LEVELS ? (sp.aba as Level) : "campaign";
  const periodo: Period = sp.periodo && sp.periodo in PERIODS ? (sp.periodo as Period) : "7d";
  const range = parseRange(sp.de, sp.ate);
  const me = await requireMember();
  const sb = await createClient(); // RLS: só as contas que o membro pode ver
  const { data: accts } = await sb.from("ad_accounts").select("id,name,nickname,connection_id").eq("archived", false).not("connection_id", "is", null).order("name");
  const contas = (accts ?? []).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
  const pedidas = new Set((sp.contas ?? "").split(",").filter(Boolean));
  const selecionadas = contas.filter((a) => pedidas.has(a.id) && canView(me.role, a.id, me.allowedAccountIds)).map((a) => a.id);
  const alvo = (selecionadas.length ? contas.filter((a) => selecionadas.includes(a.id)) : contas).slice(0, MAX_ACCOUNTS);

  const { data: dups } = await sb.from("activity_log").select("id,actor_name,target_id,result,created_at,detail").eq("action", "campanha.duplicar").order("created_at", { ascending: false }).limit(20);
  const duplicacoes = (dups ?? []).map((d) => {
    const det = (d.detail ?? {}) as { accountId?: string; error?: string };
    return { id: d.id as string, quem: (d.actor_name as string | null) ?? "—", alvo: (d.target_id as string | null) ?? "", conta: contas.find((c) => c.id === det.accountId)?.name ?? "", ok: d.result === "ok", erro: det.error ?? "", quando: d.created_at as string };
  });

  const L = LEVELS[level];
  const errors: string[] = [];
  const rows: Row[] = [];
  const totals = { campaign: 0, adset: 0, ad: 0 };
  await Promise.all(alvo.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void errors.push(`${c.name}: ${t}`);
    const cur = t.currency;
    if (!cur) return void errors.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Perfis Facebook.`);
    const act = `act_${t.fb.replace(/^act_/, "")}`;
    const filtering = (l: Level) => [{ field: "effective_status", operator: "IN", value: effectiveFilter(l) }];
    // contagem barata dos níveis (limit 0 + summary); falha aqui só zera o contador
    const count = (l: Level) => graph<{ summary?: { total_count?: number } }>(t.token, `${act}/${LEVELS[l].path}`, { params: { limit: 0, summary: "total_count", filtering: filtering(l) }, appSecret: t.appSecret })
      .then((r) => r.summary?.total_count ?? 0).catch(() => 0);
    try {
      const [objs, ins, ...others] = await Promise.all([
        graphPaged<Obj>(t.token, `${act}/${L.path}`, { fields: L.fields, limit: 200, filtering: filtering(level) }, { appSecret: t.appSecret }),
        graphPaged<Ins>(t.token, `${act}/insights`, { level, fields: `${L.id},spend,impressions,reach,frequency,ctr,cpc,clicks,inline_link_clicks,actions`, ...(range ? { time_range: range } : { date_preset: periodPreset(periodo) }), limit: 500 }, { appSecret: t.appSecret }),
        ...(Object.keys(LEVELS) as Level[]).filter((l) => l !== level).map(count),
      ]);
      (Object.keys(LEVELS) as Level[]).filter((l) => l !== level).forEach((l, i) => { totals[l] += others[i]; });
      totals[level] += objs.length;
      const byId = new Map(ins.map((i) => [i[L.id] as string, i]));
      const podeAgir = canAct(me.role, c.id, me.allowedAccountIds);
      for (const o of objs) {
        const i = byId.get(o.id);
        const spend = n(i?.spend);
        const res = i ? resultsOf(o.objective ?? o.campaign?.objective, i.actions) : null;
        const kind: BudgetKind | null = n(o.daily_budget) > 0 ? "daily" : n(o.lifetime_budget) > 0 ? "lifetime" : null;
        const minor = n(kind === "daily" ? o.daily_budget : o.lifetime_budget);
        rows.push({
          id: o.id, accountId: c.id, accountName: c.name, currency: cur, name: o.name, status: o.status, effective: o.effective_status, canAct: podeAgir,
          budgetKind: kind, budgetAmount: kind ? fromMinorUnits(minor, cur) : 0,
          budgetLabel: kind ? `${formatMinor(minor, cur)} ${kind === "daily" ? "/dia" : "vitalício"}` : "",
          bid: n(o.bid_amount) > 0 ? formatMinor(n(o.bid_amount), cur) : lanceLabel(o.bid_strategy),
          spend, impressions: n(i?.impressions), reach: n(i?.reach), frequency: n(i?.frequency), ctr: n(i?.ctr), cpc: n(i?.cpc),
          clicks: n(i?.clicks), linkClicks: n(i?.inline_link_clicks), results: res,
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
      truncado={contas.length > MAX_ACCOUNTS && !selecionadas.length}
    />
  );
}
