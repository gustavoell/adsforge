import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import type { Preset } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { AudiencesView, type AudienceRow } from "./audiences-view";

export const metadata: Metadata = { title: "Públicos" };

export default async function AudiencesPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient();
  const [{ data }, { data: accts }] = await Promise.all([
    sb.from("presets").select("*").eq("kind", "targeting").order("name"),
    sb.from("ad_accounts").select("id, name").eq("archived", false).not("connection_id", "is", null).order("name"),
  ]);
  const rows: AudienceRow[] = ((data ?? []) as Preset[]).map((p) => ({ id: p.id, name: p.name, data: p.data, createdAt: p.created_at ?? null }));
  // the dialog's Ad Account: location/interest searches use the token of an account the member can act on
  const accounts = (accts ?? []).filter((a) => canAct(me.role, a.id as string, me.allowedAccountIds)).map((a) => ({ id: a.id as string, name: (a.name as string | null) ?? (a.id as string) }));
  return <AudiencesView rows={rows} canWrite={me.role !== "visualizador"} accounts={accounts} />;
}
