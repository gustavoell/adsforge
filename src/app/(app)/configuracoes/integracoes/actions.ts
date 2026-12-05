"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { gerarChave, nomeChave } from "@/lib/mcp/chave";
import { createClient } from "@/lib/supabase/server";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
// tabela ainda não criada (migração 0022 pendente): PGRST205 (PostgREST) ou 42P01 (Postgres)
const SEM_TABELA = new Set(["PGRST205", "42P01"]);
const MIGRACAO = "Aplique a migração 0022 para usar as chaves.";
const CAMINHO = "/configuracoes/integracoes";

// a chave em claro volta só nesta resposta, para quem a criou; o banco guarda o sha256
export async function criarChave(nome: unknown): Promise<Res<{ chave: string }>> {
  await requireMember();
  const n = nomeChave.safeParse(nome);
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  const { chave, hash, prefixo } = gerarChave();
  const sb = await createClient(); // RLS: grava em nome de quem está logado
  const { data, error } = await sb.from("api_keys").insert({ name: n.data, key_hash: hash, prefix: prefixo }).select("id").single();
  if (error) return { ok: false, error: SEM_TABELA.has(error.code) ? MIGRACAO : "Não foi possível criar a chave." };
  await logActivity({ action: "integracao.chave_criar", targetType: "api_key", targetId: data.id, result: "ok", detail: { nome: n.data, prefixo } });
  revalidatePath(CAMINHO);
  return { ok: true, chave };
}

// RLS: só o autor muda, e só enquanto a chave está ativa
async function alterar(id: unknown, mudanca: { name: string } | { revoked_at: string }, acao: string): Promise<Res> {
  await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Chave inválida." };
  const sb = await createClient();
  const { data, error } = await sb.from("api_keys").update(mudanca).eq("id", id as string).select("id,name");
  if (error || !data?.length) return { ok: false, error: error && SEM_TABELA.has(error.code) ? MIGRACAO : "Não foi possível alterar a chave." };
  await logActivity({ action: acao, targetType: "api_key", targetId: id as string, result: "ok", detail: { nome: data[0].name } });
  revalidatePath(CAMINHO);
  return { ok: true };
}

export async function renomearChave(id: unknown, nome: unknown): Promise<Res> {
  const n = nomeChave.safeParse(nome);
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  return alterar(id, { name: n.data }, "integracao.chave_renomear");
}

export async function revogarChave(id: unknown): Promise<Res> {
  return alterar(id, { revoked_at: new Date().toISOString() }, "integracao.chave_revogar");
}

export type Chamada = { id: string; tool: string; result: "ok" | "erro"; created_at: string };

// últimas 50 chamadas da chave (RLS: o autor e o dono)
export async function atividadeChave(id: unknown): Promise<Res<{ chamadas: Chamada[] }>> {
  await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Chave inválida." };
  const sb = await createClient();
  const { data, error } = await sb.from("api_key_activity").select("id,tool,result,created_at").eq("key_id", id as string).order("created_at", { ascending: false }).limit(50);
  if (error) return { ok: false, error: SEM_TABELA.has(error.code) ? MIGRACAO : "Não foi possível carregar a atividade." };
  return { ok: true, chamadas: (data ?? []) as Chamada[] };
}
