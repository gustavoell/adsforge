import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { createClient } from "@/lib/supabase/server";
import { ConexoesView, type ConexaoRow } from "./conexoes-view";
import { erroDoCartao } from "./erro-cartao";

export const metadata: Metadata = { title: "Perfis Facebook" };

// token vencido pela data (a página é por requisição: a hora é a da requisição)
const vencido = (iso: string | null) => !!iso && Date.parse(iso) < Date.now();

export default async function ConexoesPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const { erro } = await searchParams;
  const sb = await createClient();
  // colunas explícitas: token_enc e app_secret_enc nunca saem do servidor
  const [{ data: conexoes }, { data: nomesFb }, { data: contas }, { data: paginas }, { data: membro }] = await Promise.all([
    sb.from("connections").select("id,kind,name,fb_business_id,app_id,permissions,status,last_error,last_sync_at,token_expires_at,created_at").order("name"),
    // shortcut: consulta à parte para a tela não quebrar antes da migração 0014 (sem ela, o nome do Facebook fica vazio); juntar à de cima depois de aplicada
    sb.from("connections").select("id,fb_name"),
    sb.from("ad_accounts").select("connection_id,status"),
    sb.from("pages").select("connection_id"),
    sb.from("members").select("name").eq("user_id", me.userId).maybeSingle(),
  ]);
  const count = (rows: { connection_id: string | null }[] | null) => {
    const m = new Map<string, number>();
    (rows ?? []).forEach((r) => r.connection_id && m.set(r.connection_id, (m.get(r.connection_id) ?? 0) + 1));
    return m;
  };
  const nContas = count((contas ?? []).filter((c) => c.status !== "sumiu"));
  const nPaginas = count(paginas);
  const nomeFb = new Map(((nomesFb ?? []) as { id: string; fb_name: string | null }[]).map((c) => [c.id, c.fb_name]));
  const rows: ConexaoRow[] = (conexoes ?? []).map((c) => ({
    id: c.id, kind: c.kind, name: c.name, fbName: nomeFb.get(c.id) ?? null, businessId: c.fb_business_id, appId: c.app_id, permissions: c.permissions ?? [],
    // vencido pela data também é "Expirada" (o criador de campanha já barra pela data)
    status: c.status === "ok" && vencido(c.token_expires_at) ? "expired" : c.status, lastError: erroDoCartao(c.last_error), lastSyncAt: c.last_sync_at, createdAt: c.created_at ?? null, accounts: nContas.get(c.id) ?? 0, pages: nPaginas.get(c.id) ?? 0,
  }));
  return <ConexoesView rows={rows} dono={me.role === "dono"} erro={erro} nome={(membro?.name as string | undefined) ?? ""} />;
}
