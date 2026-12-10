"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { generateKey, keyNameSchema } from "@/lib/mcp/api-key";
import { createClient } from "@/lib/supabase/server";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
// table not created yet (migration 0022 pending): PGRST205 (PostgREST) or 42P01 (Postgres)
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);
const MIGRATION_NOTICE = "Aplique a migração 0022 para usar as chaves.";
const PAGE_PATH = "/configuracoes/integracoes";

// scopes column not created yet (migration 0030 pending)
const MISSING_COLUMN_CODES = new Set(["PGRST204", "42703"]);

// the plaintext key is returned only in this response, to whoever created it; the database stores the sha256.
// write scope (pause, activate with confirmation, change budget): only the owner grants it, and the 0030 RLS checks again
export async function createApiKey(name: unknown, write: unknown = false): Promise<Res<{ apiKey: string }>> {
  const me = await requireMember();
  const n = keyNameSchema.safeParse(name);
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  if (write === true && me.role !== "dono") return { ok: false, error: "Só o dono pode criar chave com permissão de escrita." };
  const { key, hash, prefix } = generateKey();
  const sb = await createClient(); // RLS: writes on behalf of the logged-in user
  const { data, error } = await sb.from("api_keys").insert({ name: n.data, key_hash: hash, prefix, ...(write === true ? { scopes: ["leitura", "escrita"] } : {}) }).select("id").single();
  if (error) return { ok: false, error: MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : MISSING_COLUMN_CODES.has(error.code) ? "Aplique a migração 0030 para criar chaves com escrita." : "Não foi possível criar a chave." };
  await logActivity({ action: "integracao.chave_criar", targetType: "api_key", targetId: data.id, result: "ok", detail: { nome: n.data, prefixo: prefix, escrita: write === true } });
  revalidatePath(PAGE_PATH);
  return { ok: true, apiKey: key };
}

// RLS: only the author changes it, and only while the key is active
async function updateKey(id: unknown, change: { name: string } | { revoked_at: string }, action: string): Promise<Res> {
  await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Chave inválida." };
  const sb = await createClient();
  const { data, error } = await sb.from("api_keys").update(change).eq("id", id as string).select("id,name");
  if (error || !data?.length) return { ok: false, error: error && MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível alterar a chave." };
  await logActivity({ action, targetType: "api_key", targetId: id as string, result: "ok", detail: { nome: data[0].name } });
  revalidatePath(PAGE_PATH);
  return { ok: true };
}

export async function renameApiKey(id: unknown, name: unknown): Promise<Res> {
  const n = keyNameSchema.safeParse(name);
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  return updateKey(id, { name: n.data }, "integracao.chave_renomear");
}

export async function revokeApiKey(id: unknown): Promise<Res> {
  return updateKey(id, { revoked_at: new Date().toISOString() }, "integracao.chave_revogar");
}

export type ApiKeyCall = { id: string; tool: string; result: "ok" | "erro"; created_at: string };

// the key's last 50 calls (RLS: the author and the owner)
export async function apiKeyActivity(id: unknown): Promise<Res<{ calls: ApiKeyCall[] }>> {
  await requireMember();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Chave inválida." };
  const sb = await createClient();
  const { data, error } = await sb.from("api_key_activity").select("id,tool,result,created_at").eq("key_id", id as string).order("created_at", { ascending: false }).limit(50);
  if (error) return { ok: false, error: MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível carregar a atividade." };
  return { ok: true, calls: (data ?? []) as ApiKeyCall[] };
}
