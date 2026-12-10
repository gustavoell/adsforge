import { createHash } from "node:crypto";
import { decrypt, encrypt } from "@/lib/crypto";
import type { ProxyRow } from "@/lib/db-types";
import { normalizeCountry, validateProxyInput } from "./parse";
import type { ConnectionProxyColumns, ProxyConfig, ProxyMode, ProxyProtocol, ProxySelectionInput, ProxySettings, ProxyTarget } from "./types";

type DbProxyRow = {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username_enc: string | null;
  password_enc: string | null;
  country: string | null;
  active: boolean;
};

type QueryRes<T> = PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>;

export type ProxyDbLike = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (col: string, val: unknown) => {
        maybeSingle: () => QueryRes<Record<string, unknown>>;
        order: (col: string, opts?: { ascending?: boolean }) => QueryRes<Record<string, unknown>[]>;
      };
      maybeSingle: () => QueryRes<Record<string, unknown>>;
      order: (col: string, opts?: { ascending?: boolean }) => QueryRes<Record<string, unknown>[]>;
    };
  };
};

export const DEFAULT_PROXY_SETTINGS: ProxySettings = { blockIpLeak: false, requireRemoteDns: true };

const isMissingSchema = (e: { code?: string } | null | undefined) =>
  e?.code === "42703" || e?.code === "42P01" || e?.code === "PGRST204" || e?.code === "PGRST205";

const safeDecrypt = (enc: string | null | undefined): string | null => {
  if (!enc) return null;
  try {
    return decrypt(enc);
  } catch {
    return null;
  }
};

export function pickPoolProxy(connectionKey: string, activeProxies: DbProxyRow[]): DbProxyRow | null {
  if (!activeProxies.length) return null;
  const sorted = [...activeProxies].sort((a, b) => a.id.localeCompare(b.id));
  const digest = createHash("sha256").update(connectionKey).digest();
  const idx = digest.readUInt32BE(0) % sorted.length;
  return sorted[idx];
}

export async function getProxySettings(sb: ProxyDbLike): Promise<ProxySettings> {
  const { data, error } = await sb.from("proxy_settings").select("block_ip_leak,require_remote_dns").eq("id", 1).maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return DEFAULT_PROXY_SETTINGS;
    throw new Error(error.message ?? "Erro ao ler configurações de proxy.");
  }
  if (!data) return DEFAULT_PROXY_SETTINGS;
  return {
    blockIpLeak: Boolean(data.block_ip_leak),
    requireRemoteDns: data.require_remote_dns === undefined ? true : Boolean(data.require_remote_dns),
  };
}

export async function listActivePoolProxies(sb: ProxyDbLike): Promise<DbProxyRow[]> {
  const { data, error } = await sb
    .from("proxies")
    .select("id,name,protocol,host,port,username_enc,password_enc,country,active")
    .eq("active", true)
    .order("name", { ascending: true });
  if (error) {
    if (isMissingSchema(error)) return [];
    throw new Error(error.message ?? "Erro ao listar proxies ativos.");
  }
  return (data ?? []) as unknown as DbProxyRow[];
}

export function toProxyTarget(row: DbProxyRow): ProxyTarget | null {
  const username = row.username_enc ? safeDecrypt(row.username_enc) : null;
  const password = row.password_enc ? safeDecrypt(row.password_enc) : null;
  if ((row.username_enc && username === null) || (row.password_enc && password === null)) {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    host: row.host,
    port: row.port,
    username,
    password,
    country: row.country,
  };
}

/**
 * Resolves a connection's effective proxy applying the IP-leak protection policies.
 * A `null` return means a direct connection is allowed; `{ blocked }` blocks any call to Meta.
 */
export async function resolveConnectionProxy(
  sb: ProxyDbLike,
  conn: ConnectionProxyColumns,
  preloaded?: { settings?: ProxySettings; pool?: DbProxyRow[] },
): Promise<ProxyConfig | null> {
  const settings = preloaded?.settings ?? (await getProxySettings(sb));
  const mode: ProxyMode = conn.proxy_mode ?? "none";
  const strict = settings.blockIpLeak || conn.block_ip_leak !== false;
  const requireRemoteDns = settings.requireRemoteDns;

  if (mode === "none") {
    if (settings.blockIpLeak) {
      return {
        blocked: "Chamada bloqueada para evitar vazamento de IP: este perfil está sem proxy e o bloqueio global está ativo.",
      };
    }
    return null;
  }

  if (mode === "pool") {
    let chosen: DbProxyRow | null = null;
    if (conn.proxy_id) {
      const { data, error } = await sb
        .from("proxies")
        .select("id,name,protocol,host,port,username_enc,password_enc,country,active")
        .eq("id", conn.proxy_id)
        .maybeSingle();
      if (error && !isMissingSchema(error)) throw new Error(error.message ?? "Erro ao consultar proxy.");
      const row = data as unknown as DbProxyRow | null;
      if (!row || !row.active) {
        return {
          blocked: "O proxy vinculado a este perfil está inativo ou foi removido. Chamada bloqueada para evitar vazamento de IP.",
        };
      }
      chosen = row;
    } else {
      const active = preloaded?.pool ?? (await listActivePoolProxies(sb));
      chosen = pickPoolProxy(conn.id ?? "default", active);
      if (!chosen) {
        return {
          blocked: "Nenhum servidor proxy ativo cadastrado para atribuição automática. Chamada bloqueada para evitar vazamento de IP.",
        };
      }
    }
    const target = toProxyTarget(chosen);
    if (!target) {
      return {
        blocked: "Não foi possível ler as credenciais do proxy. Chamada bloqueada para evitar vazamento de IP.",
      };
    }
    if (requireRemoteDns && settings.blockIpLeak && target.protocol === "socks4") {
      return {
        blocked: "Proxy SOCKS4 bloqueado pela exigência estrita de DNS remoto. Altere para SOCKS5, HTTP ou HTTPS.",
      };
    }
    return { target, requireRemoteDns: settings.blockIpLeak && requireRemoteDns };
  }

  // mode === "custom"
  const proto = conn.custom_proxy_protocol;
  const host = conn.custom_proxy_host?.trim();
  const port = conn.custom_proxy_port;
  if (!proto || !host || !port) {
    return {
      blocked: strict
        ? "Configuração de proxy personalizado incompleta. Chamada bloqueada para evitar vazamento de IP."
        : "Configuração de proxy personalizado incompleta.",
    };
  }
  const username = conn.custom_proxy_username_enc ? safeDecrypt(conn.custom_proxy_username_enc) : null;
  const password = conn.custom_proxy_password_enc ? safeDecrypt(conn.custom_proxy_password_enc) : null;
  if ((conn.custom_proxy_username_enc && username === null) || (conn.custom_proxy_password_enc && password === null)) {
    return {
      blocked: "Não foi possível decifrar as credenciais do proxy personalizado. Chamada bloqueada para evitar vazamento de IP.",
    };
  }
  if (requireRemoteDns && settings.blockIpLeak && proto === "socks4") {
    return {
      blocked: "Proxy personalizado SOCKS4 bloqueado pela exigência estrita de DNS remoto. Use SOCKS5, HTTP ou HTTPS.",
    };
  }

  return {
    target: {
      protocol: proto,
      host,
      port,
      username,
      password,
      country: normalizeCountry(conn.custom_proxy_country),
    },
    requireRemoteDns: settings.blockIpLeak && requireRemoteDns,
  };
}

export async function loadConnectionProxyById(sb: ProxyDbLike, connectionId: string): Promise<ProxyConfig | null> {
  const { data, error } = await sb
    .from("connections")
    .select(
      "id,proxy_mode,proxy_id,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_username_enc,custom_proxy_password_enc,custom_proxy_country,block_ip_leak",
    )
    .eq("id", connectionId)
    .maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return null;
    throw new Error(error.message ?? "Erro ao carregar proxy da conexão.");
  }
  if (!data) return null;
  return resolveConnectionProxy(sb, data as unknown as ConnectionProxyColumns);
}

/**
 * Picks the first active proxy (used in global checks such as /api/status when leak protection is on).
 */
export async function pickAnyActiveProxy(sb: ProxyDbLike): Promise<ProxyConfig | null> {
  const settings = await getProxySettings(sb);
  const pool = await listActivePoolProxies(sb);
  if (!pool.length) {
    return settings.blockIpLeak
      ? { blocked: "Proteção anti-vazamento ativa sem nenhum proxy cadastrado no pool." }
      : null;
  }
  const target = toProxyTarget(pool[0]);
  if (!target) {
    return { blocked: "Credenciais do proxy do pool inválidas." };
  }
  return { target, requireRemoteDns: settings.blockIpLeak && settings.requireRemoteDns };
}

export function formatProxyBadge(
  conn: {
    proxy_mode?: ProxyMode | null;
    proxy_id?: string | null;
    custom_proxy_protocol?: ProxyProtocol | null;
    custom_proxy_country?: string | null;
  },
  proxiesById: Map<string, Pick<ProxyRow, "id" | "name" | "protocol" | "country" | "active">>,
): string | null {
  const mode = conn.proxy_mode ?? "none";
  if (mode === "none") return null;
  if (mode === "pool") {
    if (!conn.proxy_id) return "Pool automático";
    const p = proxiesById.get(conn.proxy_id);
    if (!p) return "Proxy removido";
    const prefix = p.country ? `${p.country} • ` : "";
    return `${prefix}${p.name} (${p.protocol.toUpperCase()})${p.active ? "" : " • Inativo"}`;
  }
  const proto = conn.custom_proxy_protocol?.toUpperCase() ?? "Proxy";
  return conn.custom_proxy_country ? `${conn.custom_proxy_country} • ${proto}` : `Personalizado (${proto})`;
}

export type ConnectionProxyDbPatch = {
  proxy_mode: ProxyMode;
  proxy_id: string | null;
  custom_proxy_protocol: ProxyProtocol | null;
  custom_proxy_host: string | null;
  custom_proxy_port: number | null;
  custom_proxy_username_enc: string | null;
  custom_proxy_password_enc: string | null;
  custom_proxy_has_auth: boolean;
  custom_proxy_country: string | null;
  block_ip_leak: boolean;
};

/**
 * Validates the proxy selection coming from the UI/cookie, resolves the matching ProxyConfig and
 * returns the columns ready to be written to `connections` (already encrypted).
 */
export async function prepareConnectionProxyPatch(
  sb: ProxyDbLike,
  input: ProxySelectionInput,
  existing?: Pick<ConnectionProxyColumns, "custom_proxy_username_enc" | "custom_proxy_password_enc"> | null,
): Promise<{ ok: true; patch: ConnectionProxyDbPatch; config: ProxyConfig | null } | { ok: false; error: string }> {
  const blockIpLeak = input.blockIpLeak ?? true;
  const settings = await getProxySettings(sb);

  if (input.mode === "none") {
    if (settings.blockIpLeak) {
      return {
        ok: false,
        error: "A proteção global anti-vazamento de IP está ativa: escolha um proxy cadastrado ou configure um proxy personalizado.",
      };
    }
    const patch: ConnectionProxyDbPatch = {
      proxy_mode: "none",
      proxy_id: null,
      custom_proxy_protocol: null,
      custom_proxy_host: null,
      custom_proxy_port: null,
      custom_proxy_username_enc: null,
      custom_proxy_password_enc: null,
      custom_proxy_has_auth: false,
      custom_proxy_country: null,
      block_ip_leak: blockIpLeak,
    };
    return { ok: true, patch, config: null };
  }

  if (input.mode === "pool") {
    const proxyId = input.proxyId?.trim() || null;
    if (proxyId) {
      const { data, error } = await sb.from("proxies").select("id,active,protocol").eq("id", proxyId).maybeSingle();
      if (error && !isMissingSchema(error)) return { ok: false, error: "Não foi possível consultar o proxy selecionado." };
      const row = data as { id: string; active: boolean; protocol: ProxyProtocol } | null;
      if (!row) return { ok: false, error: "Proxy selecionado não encontrado." };
      if (!row.active) return { ok: false, error: "Este proxy está desativado. Ative-o ou escolha outro." };
    } else {
      const pool = await listActivePoolProxies(sb);
      if (!pool.length) return { ok: false, error: "Cadastre e ative ao menos um proxy antes de usar o pool automático." };
    }
    const patch: ConnectionProxyDbPatch = {
      proxy_mode: "pool",
      proxy_id: proxyId,
      custom_proxy_protocol: null,
      custom_proxy_host: null,
      custom_proxy_port: null,
      custom_proxy_username_enc: null,
      custom_proxy_password_enc: null,
      custom_proxy_has_auth: false,
      custom_proxy_country: null,
      block_ip_leak: blockIpLeak,
    };
    const config = await resolveConnectionProxy(sb, patch, { settings });
    if (config && "blocked" in config) return { ok: false, error: config.blocked };
    return { ok: true, patch, config };
  }

  // mode === "custom"
  if (!input.custom) return { ok: false, error: "Informe os dados do proxy personalizado." };
  const val = validateProxyInput(input.custom);
  if (!val.ok) return val;

  const username = val.data.username;
  const keepPwd = Boolean(input.custom.keepPassword) && !val.data.password && val.data.protocol !== "socks4";
  const passwordEnc = val.data.password
    ? encrypt(val.data.password)
    : keepPwd
      ? existing?.custom_proxy_password_enc ?? null
      : null;
  const usernameEnc = username ? encrypt(username) : null;

  const patch: ConnectionProxyDbPatch = {
    proxy_mode: "custom",
    proxy_id: null,
    custom_proxy_protocol: val.data.protocol,
    custom_proxy_host: val.data.host,
    custom_proxy_port: val.data.port,
    custom_proxy_username_enc: usernameEnc,
    custom_proxy_password_enc: passwordEnc,
    custom_proxy_has_auth: Boolean(usernameEnc || passwordEnc),
    custom_proxy_country: val.data.country,
    block_ip_leak: blockIpLeak,
  };
  const config = await resolveConnectionProxy(sb, patch, { settings });
  if (config && "blocked" in config) return { ok: false, error: config.blocked };
  return { ok: true, patch, config };
}
