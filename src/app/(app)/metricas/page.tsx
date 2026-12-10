import type { Metadata } from "next";
import { connection } from "next/server";
import { canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { aggregate, type AccountInsights, type InsRow } from "@/lib/metrics";
import { accountToken } from "@/lib/meta/account-token";
import { graphPaged, MetaError } from "@/lib/meta/client";
import { PERIODS, periodPreset, type Period } from "@/lib/meta/manage";
import { createClient } from "@/lib/supabase/server";
import { MetricsView } from "./metrics-view";

export const metadata: Metadata = { title: "Métricas" };

const MAX_ACCOUNTS = 15; // shortcut: one insights call per account; beyond this, choose fewer accounts

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ contas?: string; periodo?: string }> }) {
  await connection(); // per-request data
  const sp = await searchParams;
  const period: Period = sp.periodo && sp.periodo in PERIODS ? (sp.periodo as Period) : "7d";
  const me = await requireMember();
  const sb = await createClient(); // RLS: only the accounts the member can see
  const { data: accts } = await sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).not("connection_id", "is", null).order("name");
  const accounts = (accts ?? []).map((a) => ({ id: a.id as string, name: (a.nickname || a.name) as string }));
  const requested = new Set((sp.contas ?? "").split(",").filter(Boolean));
  const targets = accounts.filter((c) => requested.has(c.id) && canView(me.role, c.id, me.allowedAccountIds)).slice(0, MAX_ACCOUNTS);

  const errors: string[] = [];
  const insights: AccountInsights[] = [];
  await Promise.all(targets.map(async (c) => {
    const t = await accountToken(c.id, me, false);
    if (typeof t === "string") return void errors.push(`${c.name}: ${t}`);
    if (!t.currency) return void errors.push(`${c.name}: moeda da conta desconhecida; sincronize as contas em Perfis Facebook.`);
    try {
      const rows = await graphPaged<InsRow>(t.token, `act_${t.fb.replace(/^act_/, "")}/insights`, {
        fields: "spend,impressions,clicks,actions", time_increment: 1, date_preset: periodPreset(period), limit: 100,
      }, { appSecret: t.appSecret, proxy: t.proxy });
      insights.push({ currency: t.currency, rows });
    } catch (e) {
      errors.push(`${c.name}: ${e instanceof MetaError ? (e.kind === "auth" ? "perfil expirado; reconecte em Perfis Facebook." : e.userMessage) : "falha ao buscar na Meta."}`);
    }
  }));

  return <MetricsView accounts={accounts} selected={targets.map((c) => c.id)} period={period} blocks={aggregate(insights)} errors={errors} limited={requested.size > MAX_ACCOUNTS} />;
}
