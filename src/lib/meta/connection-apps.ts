import { decrypt, encrypt } from "@/lib/crypto";
import type { ConnectionApp, ConnectionAppSecret } from "@/lib/db-types";
import { MetaError } from "./client";
import { metaErrorMessage } from "./errors";

export type AppCredential = {
  id: string | null;
  connectionId: string;
  label: string;
  appId: string | null;
  token: string;
  appSecret: string | undefined;
  isDefault: boolean;
  lastUsedAt: string | null;
};

export type ConnectionFallbackRow = {
  id: string;
  kind: string;
  name?: string | null;
  token_enc: string;
  app_secret_enc?: string | null;
  app_id?: string | null;
  status?: string | null;
  last_error?: string | null;
};

// Minimal Supabase client for reads/writes without coupling to "server-only" (also used in the worker)
type QueryError = { code?: string; message?: string } | null;
type QueryRes<T> = PromiseLike<{ data: T | null; error: QueryError }>;
export type ConnectionAppsDb = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: unknown) => {
        order: (col: string, opts?: { ascending?: boolean }) => QueryRes<Record<string, unknown>[]>;
        maybeSingle: () => QueryRes<Record<string, unknown>>;
      } & QueryRes<Record<string, unknown>[]>;
      in: (col: string, vals: unknown[]) => QueryRes<Record<string, unknown>[]>;
    };
    insert: (row: Record<string, unknown>) => {
      select: (cols: string) => {
        single: () => QueryRes<Record<string, unknown>>;
      };
    } & QueryRes<unknown>;
    update: (patch: Record<string, unknown>) => {
      eq: (col: string, val: unknown) => {
        eq: (col: string, val: unknown) => QueryRes<unknown>;
      } & QueryRes<unknown>;
    };
    delete: () => {
      eq: (col: string, val: unknown) => {
        eq: (col: string, val: unknown) => QueryRes<unknown>;
      };
    };
  };
};

const APP_SECRET_COLS =
  "id,connection_id,label,app_id,app_secret_enc,token_enc,is_default,active,status,last_error,last_used_at,created_at";
const APP_PUBLIC_COLS =
  "id,connection_id,label,app_id,is_default,active,status,last_error,last_used_at,created_at";

const isMissingSchema = (e: QueryError | undefined) =>
  e?.code === "42703" || e?.code === "42P01" || e?.code === "PGRST204" || e?.code === "PGRST205";

// Strips any accidental token/secret before saving to last_error
export function sanitizeAppError(message: string): string {
  return message
    .replace(/EAA[A-Za-z0-9]{10,}/g, "[token]")
    .replace(/(access_token|client_secret|appsecret_proof)=[^&\s]+/gi, "$1=[redacted]")
    .slice(0, 300);
}

export function encryptAppCredentials(input: { token: string; appSecret?: string | null }): {
  token_enc: string;
  app_secret_enc: string | null;
} {
  return {
    token_enc: encrypt(input.token),
    app_secret_enc: input.appSecret ? encrypt(input.appSecret) : null,
  };
}

export function resolveAppSecret(
  app: { app_secret_enc?: string | null; app_id?: string | null },
  connKind: string,
): string | undefined {
  if (app.app_secret_enc) return decrypt(app.app_secret_enc);
  if (connKind === "system_user") {
    return app.app_id && app.app_id !== process.env.META_APP_ID ? "" : undefined;
  }
  if (connKind === "app") {
    if (app.app_id && app.app_id !== process.env.META_APP_ID) {
      throw new Error("App da conexão sem App Secret.");
    }
    return undefined;
  }
  return app.app_id && app.app_id !== process.env.META_APP_ID ? "" : undefined;
}

export function selectAppCandidates<
  T extends Pick<ConnectionApp, "id" | "active" | "status" | "is_default" | "last_used_at" | "created_at">,
>(apps: T[], excludeIds?: ReadonlySet<string>): T[] {
  return apps
    .filter((a) => a.active && a.status === "ok" && !excludeIds?.has(a.id))
    .sort((a, b) => {
      const ta = a.last_used_at ? Date.parse(a.last_used_at) : -Infinity;
      const tb = b.last_used_at ? Date.parse(b.last_used_at) : -Infinity;
      if (ta !== tb) return ta - tb;
      if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
      const ca = Date.parse(a.created_at);
      const cb = Date.parse(b.created_at);
      if (ca !== cb) return ca - cb;
      return a.id.localeCompare(b.id);
    });
}

export function resolveAppCredential(app: ConnectionAppSecret, connKind: string): AppCredential {
  return {
    id: app.id,
    connectionId: app.connection_id,
    label: app.label,
    appId: app.app_id,
    token: decrypt(app.token_enc),
    appSecret: resolveAppSecret(app, connKind),
    isDefault: app.is_default,
    lastUsedAt: app.last_used_at,
  };
}

export function resolveConnectionCredentials(
  apps: ConnectionAppSecret[],
  conn: ConnectionFallbackRow,
  excludeIds?: ReadonlySet<string>,
): { credentials: AppCredential[]; exhaustedReason: "auth" | "inactive" | null } {
  if (!apps.length) {
    return {
      credentials: [
        {
          id: null,
          connectionId: conn.id,
          label: conn.name?.trim() || "APP 1",
          appId: conn.app_id ?? null,
          token: decrypt(conn.token_enc),
          appSecret: resolveAppSecret(conn, conn.kind),
          isDefault: true,
          lastUsedAt: null,
        },
      ],
      exhaustedReason: null,
    };
  }
  const ordered = selectAppCandidates(apps, excludeIds);
  const credentials: AppCredential[] = [];
  for (const app of ordered) {
    try {
      credentials.push(resolveAppCredential(app, conn.kind));
    } catch {
      // skip an app with a corrupted secret so the others can be used as fallback
    }
  }
  if (!credentials.length) {
    const hasExpired = apps.some((a) => a.active && a.status === "expired");
    return { credentials: [], exhaustedReason: hasExpired ? "auth" : "inactive" };
  }
  return { credentials, exhaustedReason: null };
}

export async function loadConnectionAppsWithSecrets(
  sb: ConnectionAppsDb,
  connectionId: string,
): Promise<ConnectionAppSecret[]> {
  const tbl = sb.from("connection_apps") as unknown as {
    select?: (cols: string) => {
      eq?: (col: string, val: unknown) => {
        order?: (col: string, opts?: { ascending?: boolean }) => QueryRes<Record<string, unknown>[]>;
      };
    };
  };
  const q = tbl?.select?.(APP_SECRET_COLS)?.eq?.("connection_id", connectionId);
  if (typeof q?.order !== "function") return [];
  const { data, error } = await q.order("created_at", { ascending: true });
  if (error) {
    if (isMissingSchema(error)) return [];
    throw new Error(error.message ?? "Erro ao carregar apps da conexão.");
  }
  return ((data ?? []) as unknown as ConnectionAppSecret[]).filter(
    (r) => r && r.connection_id === connectionId && typeof r.token_enc === "string",
  );
}

export async function loadConnectionAppsPublic(
  sb: ConnectionAppsDb,
  connectionId: string,
): Promise<ConnectionApp[]> {
  const tbl = sb.from("connection_apps") as unknown as {
    select?: (cols: string) => {
      eq?: (col: string, val: unknown) => {
        order?: (col: string, opts?: { ascending?: boolean }) => QueryRes<Record<string, unknown>[]>;
      };
    };
  };
  const q = tbl?.select?.(APP_PUBLIC_COLS)?.eq?.("connection_id", connectionId);
  if (typeof q?.order !== "function") return [];
  const { data, error } = await q.order("created_at", { ascending: true });
  if (error) {
    if (isMissingSchema(error)) return [];
    throw new Error(error.message ?? "Erro ao listar apps da conexão.");
  }
  return ((data ?? []) as unknown as ConnectionApp[]).filter((r) => r && r.connection_id === connectionId);
}

export function defaultAppLabelForConnection(name?: string | null, index = 1): string {
  const base = (name ?? "").trim().slice(0, 70) || "Perfil";
  return `${base} - APP ${index}`;
}

// Ensures the initial connection_apps entry when a connection hasn't been backfilled yet
export async function ensureDefaultConnectionApp(
  sb: ConnectionAppsDb,
  conn: ConnectionFallbackRow,
): Promise<ConnectionAppSecret[]> {
  const existing = await loadConnectionAppsWithSecrets(sb, conn.id);
  if (existing.length) return existing;
  const status = conn.status === "expired" || conn.status === "error" ? conn.status : "ok";
  const { error } = await sb.from("connection_apps").insert({
    connection_id: conn.id,
    label: defaultAppLabelForConnection(conn.name, 1),
    app_id: conn.app_id ?? null,
    app_secret_enc: conn.app_secret_enc ?? null,
    token_enc: conn.token_enc,
    is_default: true,
    active: true,
    status,
    last_error: conn.last_error ? sanitizeAppError(conn.last_error) : null,
  });
  if (error && !isMissingSchema(error) && error.code !== "23505") {
    throw new Error(error.message ?? "Erro ao inicializar app padrão da conexão.");
  }
  return loadConnectionAppsWithSecrets(sb, conn.id);
}

export async function markAppUsed(sb: ConnectionAppsDb, appId: string, at?: string): Promise<void> {
  const tbl = sb.from("connection_apps") as unknown as { update?: (p: Record<string, unknown>) => { eq?: (c: string, v: unknown) => QueryRes<unknown> } };
  if (typeof tbl?.update !== "function") return;
  const { error } = await tbl
    .update({ last_used_at: at ?? new Date().toISOString(), last_error: null })
    .eq!("id", appId);
  if (error && !isMissingSchema(error)) {
    throw new Error(error.message ?? "Erro ao registrar uso do app.");
  }
}

export async function markAppFailure(
  sb: ConnectionAppsDb,
  appId: string,
  kind: "auth" | "rate_limit" | "error",
  message: string,
  at?: string,
): Promise<void> {
  const tbl = sb.from("connection_apps") as unknown as { update?: (p: Record<string, unknown>) => { eq?: (c: string, v: unknown) => QueryRes<unknown> } };
  if (typeof tbl?.update !== "function") return;
  const patch: Record<string, unknown> = {
    last_error: sanitizeAppError(message),
    last_used_at: at ?? new Date().toISOString(),
  };
  if (kind === "auth") patch.status = "expired";
  else if (kind === "error") patch.status = "error";
  const { error } = await tbl.update(patch).eq!("id", appId);
  if (error && !isMissingSchema(error)) {
    throw new Error(error.message ?? "Erro ao registrar falha do app.");
  }
}

export function isRotatableMetaError(err: unknown): err is MetaError {
  return err instanceof MetaError && (err.kind === "rate_limit" || err.kind === "auth");
}

export async function withAppFallback<T>(
  candidates: AppCredential[],
  fn: (cred: AppCredential) => Promise<T>,
  hooks?: {
    onSuccess?: (cred: AppCredential) => Promise<void> | void;
    onFailure?: (cred: AppCredential, err: MetaError) => Promise<void> | void;
  },
): Promise<T> {
  if (!candidates.length) {
    throw new MetaError("Nenhum app ativo disponível neste perfil.", 190, "auth", "Nenhum app ativo disponível neste perfil.");
  }
  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    const cred = candidates[i];
    try {
      const res = await fn(cred);
      await hooks?.onSuccess?.(cred);
      return res;
    } catch (e) {
      lastError = e;
      if (!isRotatableMetaError(e)) throw e;
      await hooks?.onFailure?.(cred, e);
      if (i + 1 >= candidates.length) throw e;
    }
  }
  throw lastError;
}

export function metaFailureReason(e: MetaError): { kind: "auth" | "rate_limit" | "error"; message: string } {
  if (e.kind === "auth") return { kind: "auth", message: "Token expirado ou inválido." };
  if (e.kind === "rate_limit") return { kind: "rate_limit", message: "Limite de chamadas atingido (rate limit)." };
  return { kind: "error", message: sanitizeAppError(metaErrorMessage(e, "Erro na chamada à Meta.")) };
}
