import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct, canView } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { RegrasView, type ContaRegras } from "./regras-view";

export const metadata: Metadata = { title: "Automação" };

// Regras automáticas oficiais da Meta (Ad Rules): ficam na própria conta de anúncio e a Meta as executa.
// Sem reenvio nem troca de criativo de reprovados: a correção segue manual em /contas/[id]/rejeitados.
export default async function AutomacaoPage() {
  await connection();
  const me = await requireMember();
  const sb = await createClient();
  const { data } = await sb.from("ad_accounts").select("id,name,nickname,currency").eq("archived", false).not("connection_id", "is", null).order("name");
  const contas: ContaRegras[] = (data ?? [])
    .filter((c) => canView(me.role, c.id, me.allowedAccountIds))
    .map((c) => ({ id: c.id, nome: (c.nickname || c.name) as string, moeda: c.currency ?? "BRL", podeEditar: canAct(me.role, c.id, me.allowedAccountIds) }));
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 lg:px-8">
      <RegrasView contas={contas} />
    </div>
  );
}
