import { timingSafeEqual } from "node:crypto";
import { encrypt } from "@/lib/crypto";
import type { Connection } from "@/lib/db-types";
import { env } from "@/lib/env";
import { graph, META_API_VERSION } from "./client";
import type { Store } from "./store";

export const STATE_COOKIE = "meta_oauth_state";
export const redirectUri = () => `${env.APP_URL}/api/meta/oauth/callback`;
const SCOPES = "ads_management,ads_read,business_management,pages_show_list,pages_read_engagement,pages_manage_ads,instagram_basic,catalog_management";

export function buildLoginUrl(state: string): string {
  // Facebook Login for Business usa config_id no lugar de scope
  const perm: Record<string, string> = env.META_LOGIN_CONFIG_ID ? { config_id: env.META_LOGIN_CONFIG_ID } : { scope: SCOPES };
  const p = new URLSearchParams({ client_id: env.META_APP_ID, redirect_uri: redirectUri(), state, ...perm, response_type: "code" });
  return `https://www.facebook.com/${META_API_VERSION}/dialog/oauth?${p}`;
}

// comparação em tempo constante; recusa ausente ou de tamanho diferente
export function verifyState(cookie: string | undefined, param: string | null): boolean {
  if (!cookie || !param) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(param);
  return a.length === b.length && timingSafeEqual(a, b);
}

type Token = { access_token: string; expires_in?: number };

export async function exchangeCode(code: string, deps: { graph?: typeof graph } = {}) {
  const g = deps.graph ?? graph;
  const appToken = `${env.META_APP_ID}|${env.META_APP_SECRET}`;
  const base = { client_id: env.META_APP_ID, client_secret: env.META_APP_SECRET };
  const short = await g<Token>(appToken, "oauth/access_token", { params: { ...base, redirect_uri: redirectUri(), code }, appSecret: null });
  const long = await g<Token>(appToken, "oauth/access_token", { params: { ...base, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token }, appSecret: null });
  return { token: long.access_token, expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null };
}

async function getStore(db?: Store) {
  return db ?? (await import("./store")).supabaseStore();
}

// grava (ou reconecta, se o mesmo perfil/usuário/BM já existe) uma conexão
async function upsertConnection(
  row: { kind: Connection["kind"]; name: string; fbUserId: string; fbBusinessId: string | null; token: string; expiresAt: Date | null; createdBy: string | null; appId?: string; appSecret?: string },
  db: Store,
): Promise<Connection> {
  const token_enc = encrypt(row.token);
  const token_expires_at = row.expiresAt?.toISOString() ?? null;
  const app = row.appSecret ? { app_id: row.appId ?? null, app_secret_enc: encrypt(row.appSecret) } : {};
  const found = await db.findConnection(row.kind, row.fbUserId, row.fbBusinessId, row.appId);
  if (found) {
    await db.patchConnection(found.id, { token_enc, token_expires_at, status: "ok", last_error: null, ...app });
    return { ...found, token_expires_at, status: "ok", last_error: null };
  }
  return db.insertConnection({ kind: row.kind, name: row.name, fb_user_id: row.fbUserId, fb_business_id: row.fbBusinessId, token_enc, token_expires_at, created_by: row.createdBy, ...app });
}

export async function saveProfile(
  p: { fbUserId: string; name: string; token: string; expiresAt: Date | null; createdBy: string | null },
  db?: Store,
) {
  return upsertConnection({ kind: "profile", name: p.name, fbUserId: p.fbUserId, fbBusinessId: null, token: p.token, expiresAt: p.expiresAt, createdBy: p.createdBy }, await getStore(db));
}

// confere o token (/me) e o acesso à BM antes de salvar; lança MetaError se algo falhar
export async function addSystemUser(
  token: string,
  businessId: string,
  deps: { graph?: typeof graph; db?: Store; createdBy?: string | null } = {},
): Promise<Connection> {
  const g = deps.graph ?? graph;
  const me = await g<{ id: string; name?: string }>(token, "me", { params: { fields: "id,name" } });
  const bm = await g<{ name: string }>(token, businessId, { params: { fields: "name" } });
  const db = await getStore(deps.db);
  return upsertConnection(
    { kind: "system_user", name: bm.name, fbUserId: me.id, fbBusinessId: businessId, token, expiresAt: null, createdBy: deps.createdBy ?? null },
    db,
  );
}

// "App do Facebook": valida o token (/me com o proof do segredo DESSE app), troca por um de longa duração
// e guarda token + App ID + App Secret cifrados; lança MetaError se algo falhar
export async function addAppConnection(
  input: { appId: string; appSecret: string; token: string },
  deps: { graph?: typeof graph; db?: Store; createdBy?: string | null } = {},
): Promise<Connection> {
  const g = deps.graph ?? graph;
  const me = await g<{ id: string; name?: string }>(input.token, "me", { params: { fields: "id,name" }, appSecret: input.appSecret });
  const long = await g<Token>(`${input.appId}|${input.appSecret}`, "oauth/access_token", {
    method: "POST", // client_secret vai no corpo, não na URL
    params: { grant_type: "fb_exchange_token", client_id: input.appId, client_secret: input.appSecret, fb_exchange_token: input.token },
    appSecret: null,
  });
  return upsertConnection(
    {
      kind: "app", name: me.name ?? `App ${input.appId}`, fbUserId: me.id, fbBusinessId: null, token: long.access_token,
      expiresAt: long.expires_in ? new Date(Date.now() + long.expires_in * 1000) : null, createdBy: deps.createdBy ?? null,
      appId: input.appId, appSecret: input.appSecret,
    },
    await getStore(deps.db),
  );
}
