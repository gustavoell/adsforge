import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { ConexoesView, type ConexaoRow } from "./conexoes-view";

export const metadata: Metadata = { title: "Perfis Facebook" };

export default async function ConexoesPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const { erro } = await searchParams;
  const sb = await createClient();
  // colunas explícitas: token_enc e app_secret_enc nunca saem do servidor
  const [{ data: conexoes }, { data: contas }, { data: paginas }] = await Promise.all([
    sb.from("connections").select("id,kind,name,fb_business_id,app_id,permissions,status,last_error,last_sync_at").order("name"),
    sb.from("ad_accounts").select("connection_id,status"),
    sb.from("pages").select("connection_id"),
  ]);
  const count = (rows: { connection_id: string | null }[] | null) => {
    const m = new Map<string, number>();
    (rows ?? []).forEach((r) => r.connection_id && m.set(r.connection_id, (m.get(r.connection_id) ?? 0) + 1));
    return m;
  };
  const nContas = count((contas ?? []).filter((c) => c.status !== "sumiu"));
  const nPaginas = count(paginas);
  const rows: ConexaoRow[] = (conexoes ?? []).map((c) => ({
    id: c.id, kind: c.kind, name: c.name, businessId: c.fb_business_id, appId: c.app_id, permissions: c.permissions ?? [],
    status: c.status, lastError: c.last_error, lastSyncAt: c.last_sync_at, accounts: nContas.get(c.id) ?? 0, pages: nPaginas.get(c.id) ?? 0,
  }));
  return <ConexoesView rows={rows} dono={me.role === "dono"} erro={erro} />;
}
