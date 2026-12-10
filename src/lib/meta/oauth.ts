import { timingSafeEqual } from "node:crypto";
import { encrypt } from "@/lib/crypto";
import type { Connection } from "@/lib/db-types";
import { env } from "@/lib/env";
import { decrypt } from "@/lib/crypto";
import type { ConnectionProxyDbPatch } from "@/lib/proxy/resolve";
import type { ProxyConfig } from "@/lib/proxy/types";
import { graph, MetaError, META_API_VERSION } from "./client";
import { localError, missingPermissions, missingPermissionsError } from "./errors";
import type { Store } from "./store";

export const STATE_COOKIE = "meta_oauth_state";
export const PROXY_COOKIE = "meta_oauth_proxy";
export const redirectUri = () => `${env.APP_URL}/api/meta/oauth/callback`;
const SCOPES = "ads_management,ads_read,business_management,pages_show_list,pages_read_engagement,pages_manage_ads,instagram_basic,catalog_management";

export function buildLoginUrl(state: string): string {
  // Facebook Login for Business uses config_id instead of scope
  const perm: Record<string, string> = env.META_LOGIN_CONFIG_ID ? { config_id: env.META_LOGIN_CONFIG_ID } : { scope: SCOPES };
  const p = new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: redirectUri(), state, ...perm, response_type: "code" });
  return `https://www.facebook.com/${META_API_VERSION}/dialog/oauth?${p}`;
}

// constant-time comparison; refuses missing or different-length values
export function verifyState(cookie: string | undefined, param: string | null): boolean {
  if (!cookie || !param) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(param);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Token = { access_token: string; expires_in?: number };

export async function exchangeCode(code: string, deps: { graph?: typeof graph; proxy?: ProxyConfig | null } = {}) {
  const g = deps.graph ?? graph;
  const appToken = `${env.META_APP_ID}|${env.META_APP_SECRET}`;
  const base = { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET };
  const short = await g<Token>(appToken, "oauth/access_token", { params: { ...base, redirect_uri: redirectUri(), code }, appSecret: null, proxy: deps.proxy });
  const long = await g<Token>(appToken, "oauth/access_token", { params: { ...base, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token }, appSecret: null, proxy: deps.proxy });
  return { token: long.access_token, expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null };
}

async function getStore(db?: Store) {
  return db ?? (await import("./store")).supabaseStore();
}

// saves a connection (or reconnects it, if the same profile/user/BM already exists)
async function upsertConnection(
  row: {
    kind: Connection["kind"];
    name: string;
    fbUserId: string;
    fbBusinessId: string | null;
    token: string;
    expiresAt: Date | null;
    createdBy: string | null;
    appId?: string;
    appSecret?: string;
    fbName?: string;
    proxyPatch?: ConnectionProxyDbPatch;
  },
  db: Store,
): Promise<Connection> {
  const token_enc = encrypt(row.token);
  const token_expires_at = row.expiresAt?.toISOString() ?? null;
  // a system user stores the app that issued the token (it decides the appsecret_proof); "app" also stores the secret
  const app = { ...(row.appId !== undefined ? { app_id: row.appId } : {}), ...(row.appSecret ? { app_secret_enc: encrypt(row.appSecret) } : {}) };
  const proxyFields = row.proxyPatch ?? {};
  const found = await db.findConnection(row.kind, row.fbUserId, row.kind === "system_user" ? null : row.fbBusinessId, row.kind === "app" ? row.appId : undefined);
  let c: Connection;
  if (found) {
    await db.patchConnection(found.id, { token_enc, token_expires_at, status: "ok", last_error: null, ...app, ...proxyFields });
    c = { ...found, token_expires_at, status: "ok", last_error: null };
  } else {
    c = await db.insertConnection({ kind: row.kind, name: row.name, fb_user_id: row.fbUserId, fb_business_id: row.fbBusinessId, token_enc, token_expires_at, created_by: row.createdBy, ...app, ...proxyFields });
  }
  if (row.fbName) await db.setFbName?.(c.id, row.fbName);
  return c;
}

export async function saveProfile(
  p: { fbUserId: string; name: string; token: string; expiresAt: Date | null; createdBy: string | null; proxyPatch?: ConnectionProxyDbPatch },
  db?: Store,
) {
  return upsertConnection({ kind: "profile", name: p.name, fbName: p.name, fbUserId: p.fbUserId, fbBusinessId: null, token: p.token, expiresAt: p.expiresAt, createdBy: p.createdBy, proxyPatch: p.proxyPatch }, await getStore(db));
}

type DebugToken = {
  data?: {
    app_id?: string; user_id?: string; is_valid?: boolean; expires_at?: number; scopes?: string[];
    granular_scopes?: { scope: string; target_ids?: string[] }[];
  };
};
export type TokenInfo = { appId: string | null; userId: string | null; scopes: string[]; bmIds: string[]; expiresAt: Date | null };

// Reads the token itself (debug_token): issuing app, user, permissions and granted BMs.
// Tries with our app's proof; if Meta refuses (another app's token), retries without proof.
// deps.appSecret: secret of the app that issued the token, when we have it (assisted system user creation)
export async function inspectToken(token: string, deps: { graph?: typeof graph; appSecret?: string; proxy?: ProxyConfig | null } = {}): Promise<TokenInfo> {
  const g = deps.graph ?? graph;
  const readToken = (appSecret?: string) => g<DebugToken>(token, "debug_token", { params: { input_token: token }, appSecret, proxy: deps.proxy });
  const r = await readToken(deps.appSecret).catch((e) => {
    if (e instanceof MetaError && e.kind === "invalid") return readToken("");
    throw e;
  });
  const d = r.data ?? {};
  if (d.is_valid === false) throw localError("auth", "Token inválido ou expirado. Gere um novo token e cole aqui.");
  const bmIds = d.granular_scopes?.find((s) => s.scope === "business_management")?.target_ids ?? [];
  return { appId: d.app_id ?? null, userId: d.user_id ?? null, scopes: d.scopes ?? [], bmIds, expiresAt: d.expires_at ? new Date(d.expires_at * 1000) : null };
}

const secretFor = (appId: string | null) => (appId && appId !== env.META_APP_ID ? "" : undefined);

// Token only: the BM and user come from the token itself; refuses if a required permission is missing; throws MetaError if anything fails.
export async function addSystemUser(
  token: string,
  opts: { name?: string; appSecret?: string; bmId?: string; proxyPatch?: ConnectionProxyDbPatch } = {},
  deps: { graph?: typeof graph; db?: Store; createdBy?: string | null; proxy?: ProxyConfig | null } = {},
): Promise<Connection> {
  const g = deps.graph ?? graph;
  const info = await inspectToken(token, { graph: g, appSecret: opts.appSecret, proxy: deps.proxy });
  const f = missingPermissions(info.scopes);
  if (f.length) throw missingPermissionsError(f);
  const appSecret = opts.appSecret ?? secretFor(info.appId);
  // the system user's name becomes the "Nome da conta do Facebook" (failing here doesn't block registration)
  const me = info.userId
    ? { id: info.userId, name: (await g<{ name?: string }>(token, "me", { params: { fields: "name" }, appSecret, proxy: deps.proxy }).catch(() => null))?.name }
    : await g<{ id: string; name?: string }>(token, "me", { params: { fields: "id,name" }, appSecret, proxy: deps.proxy });
  const bmId = opts.bmId ?? info.bmIds[0] ?? null;
  const bmName = bmId ? (await g<{ name?: string }>(token, bmId, { params: { fields: "name" }, appSecret, proxy: deps.proxy }).catch(() => ({}) as { name?: string })).name : undefined;
  const db = await getStore(deps.db);
  return upsertConnection(
    {
      kind: "system_user", name: opts.name?.trim() || bmName || me.name || "Usuário do sistema", fbUserId: me.id, fbBusinessId: bmId, token,
      expiresAt: info.expiresAt, createdBy: deps.createdBy ?? null, appId: info.appId ?? undefined, fbName: me.name,
      // assisted creation: stores the secret of the app that issued the token, for the appsecret_proof of later calls
      appSecret: opts.appSecret,
      proxyPatch: opts.proxyPatch,
    },
    db,
  );
}

// permissions granted to a profile/app token (me/permissions)
export async function grantedPermissions(token: string, appSecret: string | undefined, deps: { graph?: typeof graph; proxy?: ProxyConfig | null } = {}): Promise<string[]> {
  const g = deps.graph ?? graph;
  const r = await g<{ data?: { permission: string; status: string }[] }>(token, "me/permissions", { params: { limit: 100 }, appSecret, proxy: deps.proxy });
  return (r.data ?? []).filter((p) => p.status === "granted").map((p) => p.permission);
}

// "App do Facebook": validates the token (/me with the proof of THAT app's secret), exchanges it for a long-lived one
// and stores token + App ID + App Secret encrypted; throws MetaError if anything fails
export async function addAppConnection(
  input: { appId: string; appSecret: string; token: string; name?: string; proxyPatch?: ConnectionProxyDbPatch },
  deps: { graph?: typeof graph; db?: Store; createdBy?: string | null; proxy?: ProxyConfig | null } = {},
): Promise<Connection> {
  const g = deps.graph ?? graph;
  const me = await g<{ id: string; name?: string }>(input.token, "me", { params: { fields: "id,name" }, appSecret: input.appSecret, proxy: deps.proxy });
  const long = await exchangeLongLived(g, input.appId, input.appSecret, input.token, deps.proxy);
  const f = missingPermissions(await grantedPermissions(long.access_token, input.appSecret, { graph: g, proxy: deps.proxy }));
  if (f.length) throw missingPermissionsError(f);
  return upsertConnection(
    {
      kind: "app", name: input.name?.trim() || me.name || `App ${input.appId}`, fbUserId: me.id, fbBusinessId: null, token: long.access_token,
      expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null, createdBy: deps.createdBy ?? null,
      appId: input.appId, appSecret: input.appSecret, fbName: me.name, proxyPatch: input.proxyPatch,
    },
    await getStore(deps.db),
  );
}

const exchangeLongLived = (g: typeof graph, appId: string, appSecret: string, token: string, proxy?: ProxyConfig | null) =>
  g<Token>(`${appId}|${appSecret}`, "oauth/access_token", {
    method: "POST", // client_secret goes in the body, not in the URL
    params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: token },
    appSecret: null,
    proxy,
  });

// "Atualizar token" for an existing connection (same id): only accepts a token from the same user/system user,
// checks the permissions and swaps the stored token. A profile (Facebook login) renews through the login itself.
export async function refreshToken(connId: string, token: string, deps: { graph?: typeof graph; db?: Store } = {}): Promise<void> {
  const g = deps.graph ?? graph;
  const db = await getStore(deps.db);
  const c = await db.getConnection(connId);
  if (!c) throw localError("invalid", "Perfil não encontrado.");
  const proxy = c.proxy ?? null;
  if (proxy && "blocked" in proxy) throw localError("invalid", proxy.blocked);
  const otherUserError = localError("invalid", "Este token é de outro usuário. Para ele, use Adicionar mais Perfis.");
  if (c.kind === "system_user") {
    const storedSecret = c.app_secret_enc ? decrypt(c.app_secret_enc) : undefined;
    const info = await inspectToken(token, { graph: g, appSecret: storedSecret, proxy });
    if (c.fb_user_id && info.userId && info.userId !== c.fb_user_id) throw otherUserError;
    const f = missingPermissions(info.scopes);
    if (f.length) throw missingPermissionsError(f);
    await db.patchConnection(connId, { token_enc: encrypt(token), token_expires_at: info.expiresAt?.toISOString() ?? null, app_id: info.appId, status: "ok", last_error: null,
      // another app's token: the stored secret no longer works for the proof
      ...(c.app_secret_enc && info.appId !== c.app_id ? { app_secret_enc: null } : {}) });
    return;
  }
  if (c.kind !== "app" || !c.app_secret_enc || !c.app_id) throw localError("invalid", "Para renovar este perfil, entre de novo com o Facebook.");
  const secret = decrypt(c.app_secret_enc);
  const me = await g<{ id: string }>(token, "me", { params: { fields: "id" }, appSecret: secret, proxy });
  if (c.fb_user_id && me.id !== c.fb_user_id) throw otherUserError;
  const long = await exchangeLongLived(g, c.app_id, secret, token, proxy);
  const f = missingPermissions(await grantedPermissions(long.access_token, secret, { graph: g, proxy }));
  if (f.length) throw missingPermissionsError(f);
  await db.patchConnection(connId, {
    token_enc: encrypt(long.access_token), status: "ok", last_error: null,
    token_expires_at: long.expires_in ? new Date(Date.now() + long.expires_in * 1000).toISOString() : null,
  });
}
