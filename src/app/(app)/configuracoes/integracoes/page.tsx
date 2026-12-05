import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { IntegracoesView, type ChaveLinha } from "./integracoes-view";

export const metadata: Metadata = { title: "Integrações/MCP" };

// tabela ainda não criada (migração 0022 pendente): PGRST205 (PostgREST) ou 42P01 (Postgres)
const SEM_TABELA = new Set(["PGRST205", "42P01"]);

// /settings/integrations da referência: chaves do AdsForge para assistentes de IA e o servidor MCP em /api/mcp
export default async function IntegracoesPage() {
  await connection(); // dados por requisição
  const me = await requireMember();
  const sb = await createClient(); // RLS: as suas chaves; o dono vê todas
  const [{ data, error }, { data: membros }] = await Promise.all([
    sb.from("api_keys").select("id,user_id,name,prefix,created_at,last_used_at,revoked_at").order("created_at", { ascending: false }),
    sb.from("members").select("user_id,name"),
  ]);
  if (error && !SEM_TABELA.has(error.code)) console.error("integracoes:", error.message);
  const nome = new Map((membros ?? []).map((m) => [m.user_id as string, m.name as string]));
  const chaves: ChaveLinha[] = (data ?? []).map((k) => ({
    id: k.id, nome: k.name, prefixo: k.prefix, criada: k.created_at, ultimoUso: k.last_used_at, revogada: !!k.revoked_at,
    minha: k.user_id === me.userId, autor: k.user_id === me.userId ? null : (nome.get(k.user_id) ?? "Outro membro"),
  }));
  return <IntegracoesView chaves={chaves} url={`${env.APP_URL.replace(/\/+$/, "")}/api/mcp`} semMigracao={!!error && SEM_TABELA.has(error.code)} erro={!!error && !SEM_TABELA.has(error.code)} />;
}
