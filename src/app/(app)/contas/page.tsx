import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import type { AdAccount, BusinessRow } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { ContasView, type ContaRow } from "./contas-view";

// Gasto hoje/ontem ficou de fora: exigiria uma chamada de insights por conta a cada abertura da tela.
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
  const rows: ContaRow[] = ((contas ?? []) as AdAccount[]).map((c) => ({
    id: c.id, fbId: c.fb_account_id, name: c.name, nickname: c.nickname, bm: (c.connection_id && bmNames.get(c.connection_id)?.join(", ")) || "",
    ownership: c.ownership, status: c.status, currency: c.currency, timezone: c.timezone, spent: c.amount_spent, balance: c.balance,
    paymentState: c.payment_state, archived: c.archived, lastSyncAt: c.last_sync_at,
  }));
  return <ContasView rows={rows} dono={me.role === "dono"} />;
}
