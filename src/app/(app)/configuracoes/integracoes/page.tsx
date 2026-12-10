import type { Metadata } from "next";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { env } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { IntegrationsView, type ApiKeyRow } from "./integrations-view";

export const metadata: Metadata = { title: "Integrações/MCP" };

// table not created yet (migration 0022 pending): PGRST205 (PostgREST) or 42P01 (Postgres)
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);

// the reference's /settings/integrations: AdsForge keys for AI assistants and the MCP server at /api/mcp
export default async function IntegrationsPage() {
  await connection(); // per-request data
  const me = await requireMember();
  const sb = await createClient(); // RLS: your own keys; the owner sees all
  type KeyRow = { id: string; user_id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null; scopes?: string[] };
  const COLS = "id,user_id,name,prefix,created_at,last_used_at,revoked_at";
  const selectKeys = (cols: string) => sb.from("api_keys").select(cols).order("created_at", { ascending: false }).overrideTypes<KeyRow[], { merge: false }>();
  const [withScopes, { data: members }] = await Promise.all([selectKeys(`${COLS},scopes`), sb.from("members").select("user_id,name")]);
  const writeScopeMissing = withScopes.error?.code === "42703"; // migration 0030 pending: keys keep working, read-only
  const { data, error } = writeScopeMissing ? await selectKeys(COLS) : withScopes;
  if (error && !MISSING_TABLE_CODES.has(error.code)) console.error("integracoes:", error.message);
  const memberNames = new Map((members ?? []).map((m) => [m.user_id as string, m.name as string]));
  const apiKeys: ApiKeyRow[] = (data ?? []).map((k) => ({
    id: k.id, name: k.name, prefix: k.prefix, createdAt: k.created_at, lastUsedAt: k.last_used_at, revoked: !!k.revoked_at, write: !!k.scopes?.includes("escrita"),
    mine: k.user_id === me.userId, author: k.user_id === me.userId ? null : (memberNames.get(k.user_id) ?? "Outro membro"),
  }));
  return <IntegrationsView apiKeys={apiKeys} url={`${env.APP_URL.replace(/\/+$/, "")}/api/mcp`} missingMigration={!!error && MISSING_TABLE_CODES.has(error.code)} error={!!error && !MISSING_TABLE_CODES.has(error.code)}
    canGrantWrite={me.role === "dono"} writeScopeMissing={writeScopeMissing} />;
}
