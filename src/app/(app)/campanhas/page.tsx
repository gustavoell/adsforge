import Link from "next/link";
import { Button } from "@/components/ui/button";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { effectiveFilter, PERIODS, periodPreset, resultsOf, reviewReasons, type BudgetKind, type Period } from "@/lib/meta/manage";
import { fromMinorUnits, toMinorUnits } from "@/lib/meta/money";
import { formatMinor } from "@/lib/naming";
import { createClient } from "@/lib/supabase/server";
import { ObjectsTable, type Row } from "./table";

const LEVELS = {
  campaign: { label: "Campanhas", path: "campaigns", id: "campaign_id", fields: "name,status,effective_status,daily_budget,lifetime_budget,objective" },
  adset: { label: "Conjuntos", path: "adsets", id: "adset_id", fields: "name,status,effective_status,daily_budget,lifetime_budget,campaign{objective}" },
  ad: { label: "Anúncios", path: "ads", id: "ad_id", fields: "name,status,effective_status,ad_review_feedback,campaign{objective}" },
} as const;
type Level = keyof typeof LEVELS;
const MAX_ACCOUNTS = 15; // shortcut: uma chamada de lista + uma de insights por conta; acima disso, filtre por conta

type Obj = { id: string; name: string; status: string; effective_status: string; daily_budget?: string; lifetime_budget?: string; objective?: string; campaign?: { objective?: string }; ad_review_feedback?: unknown };
type Ins = Record<string, string | { action_type: string; value: string }[] | undefined> & { spend?: string; impressions?: string; ctr?: string; actions?: { action_type: string; value: string }[] };

const sel = "h-8 rounded-lg border bg-background px-2 text-sm";
const num = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

export default async function CampanhasPage({ searchParams }: { searchParams: Promise<{ aba?: string; conta?: string; periodo?: string }> }) {
  const sp = await searchParams;
  const level: Level = sp.aba && sp.aba in LEVELS ? (sp.aba as Level) : "campaign";
  const periodo: Period = sp.periodo && sp.periodo in PERIODS ? (sp.periodo as Period) : "7d";
  const me = await requireMember();
  const sb = await createClient();
  const { data: accts } = await sb.from("ad_accounts").select("id,name,nickname,currency,connection_id").eq("archived", false).not("connection_id", "is", null).order("name");
  const contas = (accts ?? []).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
  const alvo = contas.filter((a) => sp.conta && sp.conta !== "todas" ? a.id === sp.conta : true).slice(0, MAX_ACCOUNTS);

  const L = LEVELS[level];
  const errors: string[] = [];
  const rows: Row[] = [];
  const spends = new Map<string, number>();
  await Promise.all(alvo.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void errors.push(`${c.name}: ${t}`);
    const cur = t.currency;
    if (!cur) return void errors.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Conexões.`);
    const act = `act_${t.fb.replace(/^act_/, "")}`;
    try {
      const [objs, ins] = await Promise.all([
        graphPaged<Obj>(t.token, `${act}/${L.path}`, {
          fields: L.fields, limit: 200,
          filtering: [{ field: "effective_status", operator: "IN", value: effectiveFilter(level) }],
        }, { appSecret: t.appSecret }),
        graphPaged<Ins>(t.token, `${act}/insights`, { level, fields: `${L.id},spend,impressions,ctr,actions`, date_preset: periodPreset(periodo), limit: 500 }, { appSecret: t.appSecret }),
      ]);
      const byId = new Map(ins.map((i) => [i[L.id] as string, i]));
      const podeAgir = canAct(me.role, c.id, me.allowedAccountIds);
      for (const o of objs) {
        const i = byId.get(o.id);
        const spend = Number(i?.spend ?? 0);
        const res = resultsOf(o.objective ?? o.campaign?.objective, i?.actions);
        const kind: BudgetKind | null = Number(o.daily_budget) > 0 ? "daily" : Number(o.lifetime_budget) > 0 ? "lifetime" : null;
        const minor = Number(kind === "daily" ? o.daily_budget : o.lifetime_budget);
        spends.set(o.id, spend);
        rows.push({
          id: o.id, accountId: c.id, accountName: c.name, name: o.name, status: o.status, effective: o.effective_status, canAct: podeAgir,
          budgetKind: kind, budgetAmount: kind ? fromMinorUnits(minor, cur) : 0,
          budgetLabel: kind ? `${formatMinor(minor, cur)} ${kind === "daily" ? "/dia" : "vitalício"}` : "",
          spend: i ? formatMinor(toMinorUnits(spend, cur), cur) : "—",
          results: res == null ? "—" : num(res),
          costPerResult: res ? formatMinor(toMinorUnits(spend / res, cur), cur) : "—",
          impressions: i?.impressions ? num(Number(i.impressions)) : "—",
          ctr: i?.ctr ? `${Number(i.ctr).toFixed(2).replace(".", ",")}%` : "—",
          reasons: o.effective_status === "DISAPPROVED" ? reviewReasons(o.ad_review_feedback) : [],
        });
      }
    } catch (e) {
      errors.push(`${c.name}: ${e instanceof MetaError ? (e.kind === "auth" ? "conexão expirada; reconecte em Conexões." : e.userMessage) : "falha ao buscar na Meta."}`);
    }
  }));
  rows.sort((a, b) => (spends.get(b.id) ?? 0) - (spends.get(a.id) ?? 0));
  const reprovados = level === "ad" ? rows.filter((r) => r.effective === "DISAPPROVED").length : 0;
  const qs = (o: Record<string, string>) => `?${new URLSearchParams({ aba: level, conta: sp.conta ?? "todas", periodo, ...o })}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Campanhas</h1>
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(LEVELS) as Level[]).map((l) => (
          <Link key={l} href={`/campanhas${qs({ aba: l })}`} className={`rounded-lg px-3 py-1.5 text-sm ${l === level ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{LEVELS[l].label}</Link>
        ))}
        <form className="ml-auto flex flex-wrap items-center gap-2">
          <input type="hidden" name="aba" value={level} />
          <select name="conta" defaultValue={sp.conta ?? "todas"} className={sel} aria-label="Conta">
            <option value="todas">Todas as contas</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select name="periodo" defaultValue={periodo} className={sel} aria-label="Período">
            {(Object.keys(PERIODS) as Period[]).map((p) => <option key={p} value={p}>{PERIODS[p].label}</option>)}
          </select>
          <Button type="submit" variant="outline">Aplicar</Button>
        </form>
      </div>
      {contas.length > MAX_ACCOUNTS && (!sp.conta || sp.conta === "todas") && <p className="text-sm text-muted-foreground">Mostrando as primeiras {MAX_ACCOUNTS} contas; filtre por conta para ver as outras.</p>}
      {errors.map((e) => <p key={e} className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{e}</p>)}
      {reprovados > 0 && <p className="rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{reprovados} anúncio(s) reprovado(s); o motivo aparece embaixo do nome.</p>}
      <ObjectsTable rows={rows} level={level} />
    </div>
  );
}
