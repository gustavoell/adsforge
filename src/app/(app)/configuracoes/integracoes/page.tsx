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
  type Linha = { id: string; user_id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null; scopes?: string[] };
  const COLS = "id,user_id,name,prefix,created_at,last_used_at,revoked_at";
  const chavesCom = (cols: string) => sb.from("api_keys").select(cols).order("created_at", { ascending: false }).overrideTypes<Linha[], { merge: false }>();
  const [comEscopo, { data: membros }] = await Promise.all([chavesCom(`${COLS},scopes`), sb.from("members").select("user_id,name")]);
  const semEscrita = comEscopo.error?.code === "42703"; // migração 0030 pendente: as chaves continuam, só de leitura
  const { data, error } = semEscrita ? await chavesCom(COLS) : comEscopo;
  if (error && !SEM_TABELA.has(error.code)) console.error("integracoes:", error.message);
  const nome = new Map((membros ?? []).map((m) => [m.user_id as string, m.name as string]));
  const chaves: ChaveLinha[] = (data ?? []).map((k) => ({
    id: k.id, nome: k.name, prefixo: k.prefix, criada: k.created_at, ultimoUso: k.last_used_at, revogada: !!k.revoked_at, escrita: !!k.scopes?.includes("escrita"),
    minha: k.user_id === me.userId, autor: k.user_id === me.userId ? null : (nome.get(k.user_id) ?? "Outro membro"),
  }));
  return <IntegracoesView chaves={chaves} url={`${env.APP_URL.replace(/\/+$/, "")}/api/mcp`} semMigracao={!!error && SEM_TABELA.has(error.code)} erro={!!error && !SEM_TABELA.has(error.code)}
    podeEscrita={me.role === "dono"} semEscrita={semEscrita} />;
}
