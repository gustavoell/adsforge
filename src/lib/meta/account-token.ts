import "server-only";
import { canAct, type Role } from "@/lib/auth/permissions";
import { loadConnectionProxyById, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import {
  loadConnectionAppsWithSecrets,
  markAppFailure,
  markAppUsed,
  metaFailureReason,
  resolveConnectionCredentials,
  withAppFallback,
  type AppCredential,
  type ConnectionAppsDb,
} from "./connection-apps";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Me = { role: Role; allowedAccountIds: Set<string> };

export type AccountTokenAuth = {
  token: string;
  appSecret: string | undefined;
  fb: string;
  currency: string | null;
  proxy: ProxyConfig | null;
  connectionId?: string;
  appRowId?: string | null;
  candidates?: AppCredential[];
};

// Token of the account's connection (server only). The account is read through RLS; the secret and the proxy, through the admin client.
// Rotates between the active apps in connection_apps (least used first).
// Returns a pt-BR message on error or anti-leak block. `needWrite`: requires canAct (owner, or manager with the account granted).
export async function accountToken(
  accountId: string,
  me: Me,
  needWrite = true,
): Promise<AccountTokenAuth | string> {
  if (needWrite && !canAct(me.role, accountId, me.allowedAccountIds)) return "Sem permissão nesta conta.";
  const { data: a } = await (await createClient()).from("ad_accounts").select("connection_id,fb_account_id,currency").eq("id", accountId).maybeSingle();
  if (!a?.connection_id) return "A conta não tem conexão.";
  const sbAdmin = admin();
  const { data: c } = await sbAdmin.from("connections").select("id,name,kind,token_enc,app_secret_enc,app_id,status,last_error").eq("id", a.connection_id).maybeSingle();
  if (!c) return "Conexão não encontrada.";
  const proxy = await loadConnectionProxyById(sbAdmin as unknown as ProxyDbLike, a.connection_id);
  if (proxy && "blocked" in proxy) return proxy.blocked;
  try {
    const db = sbAdmin as unknown as ConnectionAppsDb;
    const apps = await loadConnectionAppsWithSecrets(db, a.connection_id as string);
    const { credentials, exhaustedReason } = resolveConnectionCredentials(apps, {
      id: a.connection_id as string,
      kind: c.kind as string,
      name: (c.name as string | null) ?? null,
      token_enc: c.token_enc as string,
      app_secret_enc: (c.app_secret_enc as string | null) ?? null,
      app_id: (c.app_id as string | null) ?? null,
      status: (c.status as string | null) ?? null,
      last_error: (c.last_error as string | null) ?? null,
    });
    if (!credentials.length) {
      return exhaustedReason === "auth"
        ? "Todos os apps deste perfil estão expirados."
        : "Nenhum app ativo disponível neste perfil.";
    }
    const picked = credentials[0];
    if (picked.id) {
      await markAppUsed(db, picked.id).catch(() => {});
    }
    return {
      token: picked.token,
      appSecret: picked.appSecret,
      fb: a.fb_account_id as string,
      currency: (a.currency as string | null) || null,
      proxy,
      connectionId: a.connection_id as string,
      appRowId: picked.id,
      candidates: credentials,
    };
  } catch {
    return "Não foi possível usar a conexão.";
  }
}

export async function withAccountTokenFallback<T>(
  auth: AccountTokenAuth,
  fn: (cred: { token: string; appSecret: string | undefined; proxy: ProxyConfig | null }) => Promise<T>,
): Promise<T> {
  if (!auth.candidates?.length) {
    return fn({ token: auth.token, appSecret: auth.appSecret, proxy: auth.proxy });
  }
  const db = admin() as unknown as ConnectionAppsDb;
  return withAppFallback(
    auth.candidates,
    (cred) => fn({ token: cred.token, appSecret: cred.appSecret, proxy: auth.proxy }),
    {
      onSuccess: async (cred) => {
        if (cred.id) await markAppUsed(db, cred.id).catch(() => {});
      },
      onFailure: async (cred, err) => {
        if (!cred.id) return;
        const { kind, message } = metaFailureReason(err);
        await markAppFailure(db, cred.id, kind, message).catch(() => {});
      },
    },
  );
}
