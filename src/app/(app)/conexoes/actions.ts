"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { decrypt, encrypt } from "@/lib/crypto";
import type { ConnectionAppSecret } from "@/lib/db-types";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graph, MetaError } from "@/lib/meta/client";
import {
  defaultAppLabelForConnection,
  encryptAppCredentials,
  ensureDefaultConnectionApp,
  loadConnectionAppsWithSecrets,
  markAppFailure,
  metaFailureReason,
  resolveAppSecret,
  type ConnectionAppsDb,
} from "@/lib/meta/connection-apps";
import { missingPermissions, metaErrorMessage, missingPermissionsError } from "@/lib/meta/errors";
import { addAppConnection, addSystemUser, buildLoginUrl, grantedPermissions, inspectToken, PROXY_COOKIE, refreshToken, STATE_COOKIE } from "@/lib/meta/oauth";
import { syncAndLog } from "@/lib/meta/run-sync";
import { createSystemUser, listBms, assetsSummary, type AppCred } from "@/lib/meta/system-user";
import { loadConnectionProxyById, prepareConnectionProxyPatch, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyConfig, ProxySelectionInput } from "@/lib/proxy/types";
import { admin } from "@/lib/supabase/admin";
import type { ErrorCode } from "./errors";

// every action re-checks on the server that the caller is the owner
async function requireOwner() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

// the URL carries only a code (the screen translates it); the reason for a sync failure stays on the profile card
function finish(error?: ErrorCode): never {
  revalidatePath("/conexoes");
  redirect(error ? `/conexoes?erro=${error}` : "/conexoes");
}

async function setOAuthCookies(proxyPayload: string) {
  const state = randomBytes(32).toString("hex");
  const jar = await cookies();
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/api/meta/oauth" };
  jar.set(STATE_COOKIE, state, opts);
  jar.set(PROXY_COOKIE, encrypt(proxyPayload), opts);
  return state;
}

// also used to reconnect a profile (the callback reuses the same user's connection)
export async function connectProfile(fd?: FormData) {
  await requireOwner();
  const rawId = fd?.get("connectionId");
  const cid = typeof rawId === "string" && z.uuid().safeParse(rawId).success ? rawId : null;
  const state = await setOAuthCookies(JSON.stringify(cid ? { existingConnectionId: cid } : { mode: "none", blockIpLeak: true }));
  redirect(buildLoginUrl(state));
}

export async function startProfileConnection(proxyInput?: ProxySelectionInput): Promise<Result> {
  await requireOwner();
  const sel: ProxySelectionInput = proxyInput ?? { mode: "none", blockIpLeak: true };
  const prep = await prepareConnectionProxyPatch(admin() as unknown as ProxyDbLike, sel);
  if (!prep.ok) return fail(prep.error);
  const state = await setOAuthCookies(JSON.stringify(sel));
  redirect(buildLoginUrl(state));
}

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });

// just the token (the BM comes from the token itself) and an optional nickname; the same system user refreshes the token
export async function addSystemUserProfile(input: { token: string; name?: string; proxy?: ProxySelectionInput }): Promise<Result> {
  const me = await requireOwner();
  const p = z.object({ token: z.string().trim().min(10), name: z.string().trim().max(80).optional() }).safeParse(input);
  if (!p.success) return fail("Cole o token do usuário do sistema.");
  const prep = await prepareConnectionProxyPatch(admin() as unknown as ProxyDbLike, input.proxy ?? { mode: "none", blockIpLeak: true });
  if (!prep.ok) return fail(prep.error);
  let id: string;
  try {
    id = (await addSystemUser(p.data.token, { name: p.data.name, proxyPatch: prep.patch }, { createdBy: me.userId, proxy: prep.config })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", erro: metaErrorMessage(e) } });
    return fail(metaErrorMessage(e, "Não deu para conectar com este token."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "system_user" } });
  return finishSync(id);
}

// "Facebook App": App ID + App Secret + token (Graph API Explorer); the secret never goes back to the browser
export async function addAppProfile(input: { appId: string; appSecret: string; token: string; name?: string; proxy?: ProxySelectionInput }): Promise<Result> {
  const me = await requireOwner();
  const p = z.object({ appId: z.string().trim().regex(/^\d{5,25}$/), appSecret: z.string().trim().min(10).max(200), token: z.string().trim().min(10), name: z.string().trim().max(80).optional() }).safeParse(input);
  if (!p.success) return fail("Confira o App ID (só números), o App Secret e o token de acesso.");
  const prep = await prepareConnectionProxyPatch(admin() as unknown as ProxyDbLike, input.proxy ?? { mode: "none", blockIpLeak: true });
  if (!prep.ok) return fail(prep.error);
  let id: string;
  try {
    id = (await addAppConnection({ ...p.data, proxyPatch: prep.patch }, { createdBy: me.userId, proxy: prep.config })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "app", erro: metaErrorMessage(e) } });
    return fail(metaErrorMessage(e, "O Facebook recusou as credenciais."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "app" } });
  return finishSync(id);
}

// Edit profile › Apps › Update token: swaps the token of the same connection (validated before saving)
export async function updateToken(input: { id: string; token: string }): Promise<Result> {
  await requireOwner();
  const p = z.object({ id: z.uuid(), token: z.string().trim().min(10) }).safeParse(input);
  if (!p.success) return fail("Cole o novo token de acesso.");
  try {
    await refreshToken(p.data.id, p.data.token);
  } catch (e) {
    await logActivity({ action: "conexao.atualizar_token", targetType: "connection", targetId: p.data.id, result: "erro", detail: { erro: metaErrorMessage(e) } });
    return fail(metaErrorMessage(e, "Não deu para atualizar o token."));
  }
  await logActivity({ action: "conexao.atualizar_token", targetType: "connection", targetId: p.data.id, result: "ok" });
  return finishSync(p.data.id);
}

// Edit profile › Apps › Validate credentials: only checks whether Facebook still accepts the token
export async function validateCredentials(input: { id: string }): Promise<Result> {
  await requireOwner();
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return fail("Dados inválidos.");
  const a = await connectionAuth(id.data);
  if (!a) return fail("Perfil não encontrado.");
  try {
    await graph(a.token, "me", { params: { fields: "id" }, appSecret: a.appSecret, proxy: a.proxy });
    return { ok: true };
  } catch (e) {
    return fail(metaErrorMessage(e, "O Facebook recusou as credenciais."));
  }
}

// credential of an "app" connection (server only); null = not an app or the secret does not decrypt
async function appCredential(id: string): Promise<AppCred | null> {
  const a = await connectionAuth(id);
  if (!a || a.kind !== "app" || !a.appSecret) return null;
  const { data: c } = await admin().from("connections").select("app_id,proxy_mode,proxy_id,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_username_enc,custom_proxy_password_enc,custom_proxy_has_auth,custom_proxy_country,block_ip_leak").eq("id", id).maybeSingle();
  if (!c?.app_id) return null;
  return {
    appId: c.app_id,
    appSecret: a.appSecret,
    token: a.token,
    proxy: a.proxy,
    proxyPatch: {
      proxy_mode: (c.proxy_mode ?? "none") as ProxySelectionInput["mode"],
      proxy_id: c.proxy_id ?? null,
      custom_proxy_protocol: c.custom_proxy_protocol ?? null,
      custom_proxy_host: c.custom_proxy_host ?? null,
      custom_proxy_port: c.custom_proxy_port ?? null,
      custom_proxy_username_enc: c.custom_proxy_username_enc ?? null,
      custom_proxy_password_enc: c.custom_proxy_password_enc ?? null,
      custom_proxy_has_auth: Boolean(c.custom_proxy_has_auth),
      custom_proxy_country: c.custom_proxy_country ?? null,
      block_ip_leak: c.block_ip_leak ?? true,
    },
  };
}
const NO_APP_CREDENTIAL = "Esta criação só funciona num perfil com credencial de App (App ID e App Secret).";

// Edit profile › Apps › Assisted System User creation: BMs the token owner belongs to
export async function listAppBMs(input: { id: string }): Promise<{ ok: true; bms: { id: string; name: string }[] } | { ok: false; error: string }> {
  await requireOwner();
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return { ok: false, error: "Dados inválidos." };
  const cred = await appCredential(id.data);
  if (!cred) return { ok: false, error: NO_APP_CREDENTIAL };
  try {
    return { ok: true, bms: await listBms(cred) };
  } catch (e) {
    return { ok: false, error: metaErrorMessage(e) };
  }
}

// creates the system user in the BM with this profile's app and registers it as a new profile (system_user)
export async function createSystemUserProfile(input: { id: string; bmId: string; name: string }): Promise<{ ok: true; notice: string } | { ok: false; error: string }> {
  const me = await requireOwner();
  const p = z.object({ id: z.uuid(), bmId: z.string().trim().regex(/^\d{5,25}$/), name: z.string().trim().min(1).max(80) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Escolha a BM e dê um nome ao usuário do sistema." };
  const cred = await appCredential(p.data.id);
  if (!cred) return { ok: false, error: NO_APP_CREDENTIAL };
  let r: Awaited<ReturnType<typeof createSystemUser>>;
  try {
    r = await createSystemUser(cred, { bmId: p.data.bmId, name: p.data.name }, { createdBy: me.userId });
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", assistida: true, origem: p.data.id, bm: p.data.bmId, erro: metaErrorMessage(e) } });
    return { ok: false, error: metaErrorMessage(e, "Não deu para criar o usuário do sistema.") };
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: r.connection.id, result: "ok", detail: { tipo: "system_user", assistida: true, origem: p.data.id, bm: p.data.bmId, contas: r.accounts, paginas: r.pages } });
  const sync = await finishSync(r.connection.id);
  const notice = assetsSummary(r.accounts, r.pages);
  return sync.ok ? { ok: true, notice } : { ok: false, error: `${notice} ${sync.error}` };
}

async function finishSync(id: string): Promise<Result> {
  const error = await syncAndLog(id);
  revalidatePath("/conexoes");
  return error ? fail(`Perfil salvo, mas a sincronização falhou: ${error}`) : { ok: true };
}

export async function renameConnection(input: { id: string; name: string }): Promise<Result> {
  await requireOwner();
  const p = z.object({ id: z.uuid(), name: z.string().trim().max(80) }).safeParse(input);
  if (!p.success) return fail("Informe um nome de até 80 caracteres.");
  let name = p.data.name;
  if (!name) {
    // blank falls back to the Facebook account name, as in the reference
    const { data } = await admin().from("connections").select("fb_name").eq("id", p.data.id).maybeSingle();
    name = ((data as { fb_name?: string | null } | null)?.fb_name ?? "").trim();
    if (!name) return fail("Informe um nome para o perfil.");
  }
  const { error } = await admin().from("connections").update({ name }).eq("id", p.data.id);
  await logActivity({ action: "conexao.renomear", targetType: "connection", targetId: p.data.id, result: error ? "erro" : "ok" });
  if (error) return fail("Não foi possível renomear.");
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function syncProfile(fd: FormData) {
  await requireOwner();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) finish("dados");
  finish((await syncAndLog(id.data)) ? "sync" : undefined);
}

export async function removeConnection(fd: FormData) {
  await requireOwner();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) finish("dados");
  // only the connection: accounts stay (connection_id becomes null) and history is preserved
  const { error } = await admin().from("connections").delete().eq("id", id.data);
  await logActivity({ action: "conexao.remover", targetType: "connection", targetId: id.data, result: error ? "erro" : "ok" });
  finish(error ? "remover" : undefined);
}

// ---- Multiple Facebook Apps per profile (owner only) ----

const exchangeLongLivedToken = (appId: string, appSecret: string, token: string, proxy?: ProxyConfig | null) =>
  graph<{ access_token: string; expires_in?: number }>(`${appId}|${appSecret}`, "oauth/access_token", {
    method: "POST",
    params: { grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: token },
    appSecret: null,
    proxy,
  });

async function loadConnAndProxy(connectionId: string) {
  const sbAdmin = admin();
  const { data: conn } = await sbAdmin
    .from("connections")
    .select("id,kind,name,fb_user_id,token_enc,app_secret_enc,app_id,status,last_error")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn) return { ok: false as const, error: "Perfil não encontrado." };
  const proxy = await loadConnectionProxyById(sbAdmin as unknown as ProxyDbLike, connectionId);
  if (proxy && "blocked" in proxy) return { ok: false as const, error: proxy.blocked };
  return {
    ok: true as const,
    sbAdmin,
    db: sbAdmin as unknown as ConnectionAppsDb,
    conn: conn as {
      id: string;
      kind: "profile" | "system_user" | "app";
      name: string;
      fb_user_id: string | null;
      token_enc: string;
      app_secret_enc: string | null;
      app_id: string | null;
      status: string;
      last_error: string | null;
    },
    proxy,
  };
}

async function validateMetaAppToken(opts: {
  token: string;
  appId: string | null;
  appSecret: string | undefined;
  connKind: "profile" | "system_user" | "app";
  expectedFbUserId: string | null;
  proxy: ProxyConfig | null;
}): Promise<string> {
  if (opts.appId && opts.appSecret) {
    const me = await graph<{ id: string }>(opts.token, "me", {
      params: { fields: "id" },
      appSecret: opts.appSecret,
      proxy: opts.proxy,
    });
    if (opts.expectedFbUserId && opts.connKind !== "system_user" && me.id !== opts.expectedFbUserId) {
      throw new Error("Este token pertence a outro perfil do Facebook.");
    }
    const long = await exchangeLongLivedToken(opts.appId, opts.appSecret, opts.token, opts.proxy);
    const f = missingPermissions(await grantedPermissions(long.access_token, opts.appSecret, { proxy: opts.proxy }));
    if (f.length) throw missingPermissionsError(f);
    return long.access_token;
  }
  if (opts.connKind === "system_user") {
    const info = await inspectToken(opts.token, { appSecret: opts.appSecret, proxy: opts.proxy });
    if (opts.expectedFbUserId && info.userId && info.userId !== opts.expectedFbUserId) {
      throw new Error("Este token é de outro usuário do sistema.");
    }
    const f = missingPermissions(info.scopes);
    if (f.length) throw missingPermissionsError(f);
    return opts.token;
  }
  const me = await graph<{ id: string }>(opts.token, "me", {
    params: { fields: "id" },
    appSecret: opts.appSecret,
    proxy: opts.proxy,
  });
  if (opts.expectedFbUserId && me.id !== opts.expectedFbUserId) {
    throw new Error("Este token pertence a outro perfil do Facebook.");
  }
  const f = missingPermissions(await grantedPermissions(opts.token, opts.appSecret, { proxy: opts.proxy }));
  if (f.length) throw missingPermissionsError(f);
  return opts.token;
}

export async function addProfileApp(input: {
  connectionId: string;
  label?: string;
  appId: string;
  appSecret: string;
  token: string;
  isDefault?: boolean;
}): Promise<Result> {
  await requireOwner();
  const p = z
    .object({
      connectionId: z.uuid(),
      label: z.string().trim().max(80).optional(),
      appId: z.string().trim().regex(/^\d{5,25}$/),
      appSecret: z.string().trim().min(10).max(200),
      token: z.string().trim().min(10),
      isDefault: z.boolean().optional(),
    })
    .safeParse(input);
  if (!p.success) return fail("Confira o App ID (só números), o App Secret e o token de acesso.");

  const ctx = await loadConnAndProxy(p.data.connectionId);
  if (!ctx.ok) return fail(ctx.error);
  const { sbAdmin, db, conn, proxy } = ctx;

  const existing = await ensureDefaultConnectionApp(db, conn);
  let longToken: string;
  try {
    longToken = await validateMetaAppToken({
      token: p.data.token,
      appId: p.data.appId,
      appSecret: p.data.appSecret,
      connKind: conn.kind,
      expectedFbUserId: conn.fb_user_id,
      proxy,
    });
  } catch (e) {
    const errMsg = e instanceof MetaError ? metaErrorMessage(e, "O Facebook recusou as credenciais.") : (e as Error).message;
    await logActivity({ action: "conexao.app_adicionar", targetType: "connection", targetId: conn.id, result: "erro", detail: { erro: errMsg } });
    return fail(errMsg);
  }

  const label = p.data.label?.trim() || defaultAppLabelForConnection(conn.name, existing.length + 1);
  const makeDefault = Boolean(p.data.isDefault) || existing.length === 0;
  if (makeDefault && existing.some((a) => a.is_default)) {
    await sbAdmin.from("connection_apps").update({ is_default: false }).eq("connection_id", conn.id).eq("is_default", true);
  }

  const enc = encryptAppCredentials({ token: longToken, appSecret: p.data.appSecret });
  const { error } = await sbAdmin.from("connection_apps").insert({
    connection_id: conn.id,
    label,
    app_id: p.data.appId,
    app_secret_enc: enc.app_secret_enc,
    token_enc: enc.token_enc,
    is_default: makeDefault,
    active: true,
    status: "ok",
    last_error: null,
  });
  if (error) {
    await logActivity({ action: "conexao.app_adicionar", targetType: "connection", targetId: conn.id, result: "erro" });
    return fail("Não foi possível salvar o app no perfil.");
  }
  await logActivity({ action: "conexao.app_adicionar", targetType: "connection", targetId: conn.id, result: "ok", detail: { label, app_id: p.data.appId } });
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function editProfileApp(input: {
  connectionId: string;
  appRowId: string;
  label: string;
  appId?: string | null;
  appSecret?: string;
  token?: string;
}): Promise<Result> {
  await requireOwner();
  const p = z
    .object({
      connectionId: z.uuid(),
      appRowId: z.uuid(),
      label: z.string().trim().min(1).max(80),
      appId: z.string().trim().regex(/^\d{5,25}$/).nullable().optional(),
      appSecret: z.string().trim().max(200).optional(),
      token: z.string().trim().optional(),
    })
    .safeParse(input);
  if (!p.success) return fail("Dados inválidos. Informe um nome de até 80 caracteres e um App ID válido.");
  if (p.data.appSecret && p.data.appSecret.length < 10) return fail("O App Secret precisa ter ao menos 10 caracteres.");
  if (p.data.token && p.data.token.length < 10) return fail("O token de acesso precisa ter ao menos 10 caracteres.");

  const ctx = await loadConnAndProxy(p.data.connectionId);
  if (!ctx.ok) return fail(ctx.error);
  const { sbAdmin, db, conn, proxy } = ctx;

  const apps = await loadConnectionAppsWithSecrets(db, conn.id);
  const target = apps.find((a) => a.id === p.data.appRowId);
  if (!target) return fail("App não encontrado neste perfil.");

  const nextAppId = p.data.appId !== undefined ? p.data.appId : target.app_id;
  const credChanged =
    (p.data.appId !== undefined && p.data.appId !== target.app_id) ||
    Boolean(p.data.appSecret) ||
    Boolean(p.data.token);

  let nextSecret: string | undefined;
  try {
    nextSecret = p.data.appSecret || resolveAppSecret({ app_secret_enc: target.app_secret_enc, app_id: nextAppId }, conn.kind);
  } catch {
    return fail("Informe o App Secret deste app.");
  }

  const patch: Record<string, unknown> = {
    label: p.data.label,
    app_id: nextAppId,
  };
  if (p.data.appSecret) {
    patch.app_secret_enc = encrypt(p.data.appSecret);
  }

  if (credChanged) {
    try {
      if (p.data.token) {
        const finalToken = await validateMetaAppToken({
          token: p.data.token,
          appId: nextAppId,
          appSecret: nextSecret,
          connKind: conn.kind,
          expectedFbUserId: conn.fb_user_id,
          proxy,
        });
        patch.token_enc = encrypt(finalToken);
      } else {
        const existingToken = decrypt(target.token_enc);
        await graph(existingToken, "me", { params: { fields: "id" }, appSecret: nextSecret, proxy });
      }
      patch.status = "ok";
      patch.last_error = null;
    } catch (e) {
      const errMsg = e instanceof MetaError ? metaErrorMessage(e, "O Facebook recusou as credenciais.") : (e as Error).message;
      await logActivity({ action: "conexao.app_editar", targetType: "connection", targetId: conn.id, result: "erro", detail: { appRowId: target.id, erro: errMsg } });
      return fail(errMsg);
    }
  }

  const { error } = await sbAdmin.from("connection_apps").update(patch).eq("id", target.id).eq("connection_id", conn.id);
  if (error) return fail("Não foi possível atualizar o app.");

  if (target.is_default && (patch.token_enc || patch.app_secret_enc)) {
    const connPatch: Record<string, unknown> = { status: "ok", last_error: null };
    if (patch.token_enc) connPatch.token_enc = patch.token_enc;
    if (conn.kind === "app") {
      connPatch.app_id = nextAppId;
      if (patch.app_secret_enc) connPatch.app_secret_enc = patch.app_secret_enc;
    }
    await sbAdmin.from("connections").update(connPatch).eq("id", conn.id);
  }

  await logActivity({ action: "conexao.app_editar", targetType: "connection", targetId: conn.id, result: "ok", detail: { appRowId: target.id } });
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function validateProfileApp(input: { connectionId: string; appRowId: string }): Promise<Result> {
  await requireOwner();
  const p = z.object({ connectionId: z.uuid(), appRowId: z.uuid() }).safeParse(input);
  if (!p.success) return fail("Dados inválidos.");

  const ctx = await loadConnAndProxy(p.data.connectionId);
  if (!ctx.ok) return fail(ctx.error);
  const { sbAdmin, db, conn, proxy } = ctx;

  const apps = await loadConnectionAppsWithSecrets(db, conn.id);
  const target = apps.find((a) => a.id === p.data.appRowId);
  if (!target) return fail("App não encontrado.");

  try {
    const token = decrypt(target.token_enc);
    const appSecret = resolveAppSecret(target, conn.kind);
    await graph(token, "me", { params: { fields: "id" }, appSecret, proxy });
    await sbAdmin
      .from("connection_apps")
      .update({ status: "ok", last_error: null })
      .eq("id", target.id)
      .eq("connection_id", conn.id);
    if (target.is_default && conn.status !== "ok") {
      await sbAdmin.from("connections").update({ status: "ok", last_error: null }).eq("id", conn.id);
    }
    revalidatePath("/conexoes");
    return { ok: true };
  } catch (e) {
    const msg = metaErrorMessage(e, "O Facebook recusou as credenciais.");
    if (e instanceof MetaError) {
      const { kind, message } = metaFailureReason(e);
      await markAppFailure(db, target.id, kind, message).catch(() => {});
    } else {
      await markAppFailure(db, target.id, "error", msg).catch(() => {});
    }
    revalidatePath("/conexoes");
    return fail(msg);
  }
}

export async function updateAppToken(input: { connectionId: string; appRowId: string; token: string }): Promise<Result> {
  await requireOwner();
  const p = z.object({ connectionId: z.uuid(), appRowId: z.uuid(), token: z.string().trim().min(10) }).safeParse(input);
  if (!p.success) return fail("Cole o novo token de acesso.");

  const ctx = await loadConnAndProxy(p.data.connectionId);
  if (!ctx.ok) return fail(ctx.error);
  const { sbAdmin, db, conn, proxy } = ctx;

  const apps = await loadConnectionAppsWithSecrets(db, conn.id);
  const target = apps.find((a) => a.id === p.data.appRowId);
  if (!target) return fail("App não encontrado.");

  let finalToken: string;
  try {
    const appSecret = resolveAppSecret(target, conn.kind);
    finalToken = await validateMetaAppToken({
      token: p.data.token,
      appId: target.app_id,
      appSecret,
      connKind: conn.kind,
      expectedFbUserId: conn.fb_user_id,
      proxy,
    });
  } catch (e) {
    const errMsg = e instanceof MetaError ? metaErrorMessage(e, "Não deu para atualizar o token.") : (e as Error).message;
    await logActivity({ action: "conexao.app_rotacionar_token", targetType: "connection", targetId: conn.id, result: "erro", detail: { appRowId: target.id, erro: errMsg } });
    return fail(errMsg);
  }

  const tokenEnc = encrypt(finalToken);
  const { error } = await sbAdmin
    .from("connection_apps")
    .update({ token_enc: tokenEnc, status: "ok", last_error: null })
    .eq("id", target.id)
    .eq("connection_id", conn.id);
  if (error) return fail("Não foi possível salvar o novo token.");

  if (target.is_default) {
    await sbAdmin.from("connections").update({ token_enc: tokenEnc, status: "ok", last_error: null }).eq("id", conn.id);
  }
  await logActivity({ action: "conexao.app_rotacionar_token", targetType: "connection", targetId: conn.id, result: "ok", detail: { appRowId: target.id } });
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function setDefaultApp(input: { connectionId: string; appRowId: string }): Promise<Result> {
  await requireOwner();
  const p = z.object({ connectionId: z.uuid(), appRowId: z.uuid() }).safeParse(input);
  if (!p.success) return fail("Dados inválidos.");

  const sbAdmin = admin();
  const db = sbAdmin as unknown as ConnectionAppsDb;
  const apps = await loadConnectionAppsWithSecrets(db, p.data.connectionId);
  const target = apps.find((a) => a.id === p.data.appRowId);
  if (!target) return fail("App não encontrado.");

  await sbAdmin.from("connection_apps").update({ is_default: false }).eq("connection_id", p.data.connectionId).eq("is_default", true);
  const { error } = await sbAdmin
    .from("connection_apps")
    .update({ is_default: true, active: true })
    .eq("id", target.id)
    .eq("connection_id", p.data.connectionId);
  if (error) return fail("Não foi possível definir o app padrão.");

  await logActivity({ action: "conexao.app_padrao", targetType: "connection", targetId: p.data.connectionId, result: "ok", detail: { appRowId: target.id } });
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function toggleAppActive(input: { connectionId: string; appRowId: string; active: boolean }): Promise<Result> {
  await requireOwner();
  const p = z.object({ connectionId: z.uuid(), appRowId: z.uuid(), active: z.boolean() }).safeParse(input);
  if (!p.success) return fail("Dados inválidos.");

  const sbAdmin = admin();
  const db = sbAdmin as unknown as ConnectionAppsDb;
  const apps: ConnectionAppSecret[] = await loadConnectionAppsWithSecrets(db, p.data.connectionId);
  const target = apps.find((a) => a.id === p.data.appRowId);
  if (!target) return fail("App não encontrado.");

  if (!p.data.active) {
    const othersActive = apps.filter((a) => a.id !== target.id && a.active);
    if (!othersActive.length) {
      return fail("Mantenha pelo menos um app ativo neste perfil.");
    }
    if (target.is_default) {
      await sbAdmin
        .from("connection_apps")
        .update({ active: false, is_default: false })
        .eq("id", target.id)
        .eq("connection_id", p.data.connectionId);
      await sbAdmin
        .from("connection_apps")
        .update({ is_default: true })
        .eq("id", othersActive[0].id)
        .eq("connection_id", p.data.connectionId);
    } else {
      await sbAdmin
        .from("connection_apps")
        .update({ active: false })
        .eq("id", target.id)
        .eq("connection_id", p.data.connectionId);
    }
  } else {
    await sbAdmin
      .from("connection_apps")
      .update({ active: true })
      .eq("id", target.id)
      .eq("connection_id", p.data.connectionId);
  }

  await logActivity({ action: "conexao.app_status", targetType: "connection", targetId: p.data.connectionId, result: "ok", detail: { appRowId: target.id, active: p.data.active } });
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function removeProfileApp(input: { connectionId: string; appRowId: string }): Promise<Result> {
  await requireOwner();
  const p = z.object({ connectionId: z.uuid(), appRowId: z.uuid() }).safeParse(input);
  if (!p.success) return fail("Dados inválidos.");

  const sbAdmin = admin();
  const db = sbAdmin as unknown as ConnectionAppsDb;
  const apps = await loadConnectionAppsWithSecrets(db, p.data.connectionId);
  const target = apps.find((a) => a.id === p.data.appRowId);
  if (!target) return fail("App não encontrado.");
  if (apps.length <= 1) return fail("Não é possível remover o único app do perfil.");

  const { error } = await sbAdmin
    .from("connection_apps")
    .delete()
    .eq("id", target.id)
    .eq("connection_id", p.data.connectionId);
  if (error) return fail("Não foi possível remover o app.");

  if (target.is_default) {
    const remaining = apps.filter((a) => a.id !== target.id);
    const nextDefault = remaining.find((a) => a.active) ?? remaining[0];
    if (nextDefault) {
      await sbAdmin
        .from("connection_apps")
        .update({ is_default: true, active: true })
        .eq("id", nextDefault.id)
        .eq("connection_id", p.data.connectionId);
    }
  }

  await logActivity({ action: "conexao.app_remover", targetType: "connection", targetId: p.data.connectionId, result: "ok", detail: { appRowId: target.id } });
  revalidatePath("/conexoes");
  return { ok: true };
}
