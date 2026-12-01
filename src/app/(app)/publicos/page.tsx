import type { Metadata } from "next";
import { connection } from "next/server";
import { canAct } from "@/lib/auth/permissions";
import { requireMember } from "@/lib/auth/require-member";
import type { Preset } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { PublicosView, type PublicoRow } from "./publicos-view";

export const metadata: Metadata = { title: "Públicos" };

export default async function PublicosPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient();
  const [{ data }, { data: accts }] = await Promise.all([
    sb.from("presets").select("*").eq("kind", "targeting").order("name"),
    sb.from("ad_accounts").select("id, name").eq("archived", false).not("connection_id", "is", null).order("name"),
  ]);
  const rows: PublicoRow[] = ((data ?? []) as Preset[]).map((p) => ({ id: p.id, name: p.name, data: p.data, createdAt: p.created_at ?? null }));
  // Conta de Anúncio da janela: as buscas de local/interesse usam o token de uma conta em que o membro pode agir
  const contas = (accts ?? []).filter((a) => canAct(me.role, a.id as string, me.allowedAccountIds)).map((a) => ({ id: a.id as string, name: (a.name as string | null) ?? (a.id as string) }));
  return <PublicosView rows={rows} canWrite={me.role !== "visualizador"} contas={contas} />;
}
