import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { spDay } from "@/lib/dashboard";
import { periodRange, periodLabel, effectiveStatus, type ReportStatusId, type ReportTypeId } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { visibleAccounts } from "./collect";
import { ReportsView } from "./reports-view";

export const metadata: Metadata = { title: "Relatórios" };
const LIMIT = 200; // shortcut: history without pagination; beyond this, paginate like /historico

export default async function ReportsPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient(); // RLS: members see their own reports; the owner sees all
  const [accounts, { data, count }] = await Promise.all([
    visibleAccounts(me),
    sb.from("relatorios").select("id,nome,tipo,status,desde,ate,created_at", { count: "exact" }).order("created_at", { ascending: false }).limit(LIMIT),
  ]);
  // without the table (migration not applied yet) the query fails: empty history and Gerar opens the live preview
  const now = new Date();
  const history = (data ?? []).map((r) => ({
    id: r.id as string, name: r.nome as string, type: r.tipo as ReportTypeId,
    status: effectiveStatus(r.status as ReportStatusId, r.created_at as string, now),
    period: periodLabel(r.desde as string, r.ate as string), createdOn: spDay(new Date(r.created_at as string)),
  }));
  return (
    <ReportsView
      accounts={accounts} history={history} total={count ?? history.length} today={spDay(now)}
      periods={{ mensal: periodRange("mensal", now), semanal: periodRange("semanal", now) }}
    />
  );
}
