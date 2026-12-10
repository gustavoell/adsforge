import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { RulesView, type RuleAccount } from "./rules-view";

export const metadata: Metadata = { title: "Automação" };

// Meta's official automated rules (Ad Rules): they live in the ad account itself and Meta runs them.
// No resubmission or creative swap for rejected ads: fixing stays manual at /contas/[id]/rejeitados.
export default async function AutomationPage() {
  await connection();
  const me = await requireMember();
  const sb = await createClient();
  const { data } = await sb.from("ad_accounts").select("id,name,nickname,currency").eq("archived", false).not("connection_id", "is", null).order("name");
  const accounts: RuleAccount[] = (data ?? [])
    .filter((c) => canView(me.role, c.id, me.allowedAccountIds))
    .map((c) => ({ id: c.id, name: (c.nickname || c.name) as string, currency: c.currency ?? "BRL", canEdit: canAct(me.role, c.id, me.allowedAccountIds) }));
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 lg:px-8">
      <RulesView accounts={accounts} />
    </div>
  );
}
