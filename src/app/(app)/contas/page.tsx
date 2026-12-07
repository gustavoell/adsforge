import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { normStatus, utcOffsetLabel } from "@/lib/contas";
import type { AdAccount, BusinessRow } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { ContasView, type ContaRow, type LimpezaRow } from "./contas-view";
import { gastoDoDia } from "./gasto";

export const metadata: Metadata = { title: "Contas de Anúncio" };

export default async function ContasPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient(); // RLS: gestor/visualizador só veem as liberadas
  const [{ data: contas }, { data: bms }] = await Promise.all([
    sb.from("ad_accounts").select("*").order("name"),
    sb.from("businesses").select("id,connection_id,fb_business_id,name"),
  ]);
  const bmNames = new Map<string, string[]>();
  ((bms ?? []) as BusinessRow[]).forEach((b) => bmNames.set(b.connection_id, [...(bmNames.get(b.connection_id) ?? []), b.name]));
  const agora = new Date();
  const rows: ContaRow[] = ((contas ?? []) as AdAccount[]).map((c) => ({
    id: c.id, fbId: c.fb_account_id, name: c.name, nickname: c.nickname, bm: (c.connection_id && bmNames.get(c.connection_id)?.join(", ")) || "",
    ownership: c.ownership, status: normStatus(c.status), currency: c.currency, timezone: c.timezone, fuso: utcOffsetLabel(c.timezone), spent: c.amount_spent, balance: c.balance,
    paymentState: c.payment_state, archived: c.archived, lastSyncAt: c.last_sync_at,
    // gasto lido pela sincronização; só vale se a leitura foi hoje no fuso da conta
    spendToday: gastoDoDia(c.spend_today, c.spend_read_at, c.timezone, agora), spendYesterday: gastoDoDia(c.spend_yesterday, c.spend_read_at, c.timezone, agora),
    setupStatus: c.setup_status, setupCheckedAt: c.setup_checked_at, setupPages: c.setup_pages, setupPixels: c.setup_pixels,
    testedAt: c.tested_at ?? null, testedNote: c.tested_note ?? null, warmedAt: c.warmed_at ?? null, warmedNote: c.warmed_note ?? null,
  }));
  const dono = me.role === "dono";
  const canWrite = me.role !== "visualizador";
  const { data: logs } = dono
    ? await sb.from("activity_log").select("id,actor_name,target_id,created_at,detail").eq("action", "conta.limpeza").order("created_at", { ascending: false }).limit(100)
    : { data: [] };
  const limpezas: LimpezaRow[] = (logs ?? []).map((l) => {
    const d = (l.detail ?? {}) as Record<string, unknown>;
    const n = (k: string) => Number(d[k]) || 0;
    return { id: l.id as string, quando: l.created_at as string, contaId: (l.target_id as string | null) ?? null, quem: (l.actor_name as string | null) ?? "—", acao: String(d.acao ?? ""), total: n("total"), feitas: n("feitas"), puladas: n("puladas"), erros: n("erros") };
  });
  return <ContasView rows={rows} dono={dono} canWrite={canWrite} limpezas={limpezas} />;
}
