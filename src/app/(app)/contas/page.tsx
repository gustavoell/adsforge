import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { normStatus, utcOffsetLabel } from "@/lib/accounts";
import type { AdAccount, BusinessRow } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { AccountsView, type AdAccountRow, type CleanupRow } from "./accounts-view";
import { spendOfDay } from "./spend";

export const metadata: Metadata = { title: "Contas de Anúncio" };

export default async function AccountsPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient(); // RLS: manager/viewer only see the granted ones
  const [{ data: accounts }, { data: bms }] = await Promise.all([
    sb.from("ad_accounts").select("*").order("name"),
    sb.from("businesses").select("id,connection_id,fb_business_id,name"),
  ]);
  const bmNames = new Map<string, string[]>();
  ((bms ?? []) as BusinessRow[]).forEach((b) => bmNames.set(b.connection_id, [...(bmNames.get(b.connection_id) ?? []), b.name]));
  const now = new Date();
  const rows: AdAccountRow[] = ((accounts ?? []) as AdAccount[]).map((c) => ({
    id: c.id, fbId: c.fb_account_id, name: c.name, nickname: c.nickname, bm: (c.connection_id && bmNames.get(c.connection_id)?.join(", ")) || "",
    ownership: c.ownership, status: normStatus(c.status), currency: c.currency, timezone: c.timezone, utcOffset: utcOffsetLabel(c.timezone), spent: c.amount_spent, balance: c.balance,
    paymentState: c.payment_state, archived: c.archived, lastSyncAt: c.last_sync_at,
    // spend read by the sync; only valid if the read happened today in the account's time zone
    spendToday: spendOfDay(c.spend_today, c.spend_read_at, c.timezone, now), spendYesterday: spendOfDay(c.spend_yesterday, c.spend_read_at, c.timezone, now),
    setupStatus: c.setup_status, setupCheckedAt: c.setup_checked_at, setupPages: c.setup_pages, setupPixels: c.setup_pixels,
    testedAt: c.tested_at ?? null, testedNote: c.tested_note ?? null, warmedAt: c.warmed_at ?? null, warmedNote: c.warmed_note ?? null,
  }));
  const owner = me.role === "dono";
  const canWrite = me.role !== "visualizador";
  const { data: logs } = owner
    ? await sb.from("activity_log").select("id,actor_name,target_id,created_at,detail").eq("action", "conta.limpeza").order("created_at", { ascending: false }).limit(100)
    : { data: [] };
  const cleanups: CleanupRow[] = (logs ?? []).map((l) => {
    const d = (l.detail ?? {}) as Record<string, unknown>;
    const n = (k: string) => Number(d[k]) || 0;
    return { id: l.id as string, createdAt: l.created_at as string, accountId: (l.target_id as string | null) ?? null, actor: (l.actor_name as string | null) ?? "—", action: String(d.acao ?? ""), total: n("total"), done: n("feitas"), skipped: n("puladas"), errors: n("erros") };
  });
  return <AccountsView rows={rows} isOwner={owner} canWrite={canWrite} cleanups={cleanups} />;
}
