import "server-only";
import { canAct, type Role } from "@/lib/auth/permissions";
import { decrypt } from "@/lib/crypto";
import { appSecretOf } from "./app-secret";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Me = { role: Role; allowedAccountIds: Set<string> };

// Token da conexão da conta (só no servidor). A conta é lida pelo RLS; o segredo, pelo cliente admin.
// Devolve mensagem pt-BR em caso de erro. `needWrite`: exige canAct (dono, ou gestor com a conta liberada).
export async function accountToken(accountId: string, me: Me, needWrite = true): Promise<{ token: string; appSecret: string | undefined; fb: string; currency: string | null } | string> {
  if (needWrite && !canAct(me.role, accountId, me.allowedAccountIds)) return "Sem permissão nesta conta.";
  const { data: a } = await (await createClient()).from("ad_accounts").select("connection_id,fb_account_id,currency").eq("id", accountId).maybeSingle();
  if (!a?.connection_id) return "A conta não tem conexão.";
  const { data: c } = await admin().from("connections").select("kind,token_enc,app_secret_enc,app_id").eq("id", a.connection_id).maybeSingle();
  if (!c) return "Conexão não encontrada.";
  try { return { token: decrypt(c.token_enc), appSecret: appSecretOf(c), fb: a.fb_account_id as string, currency: (a.currency as string | null) || null }; } catch { return "Não foi possível usar a conexão."; }
}
