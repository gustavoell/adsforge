import { z } from "zod";
import type { ProxyProtocol } from "./types";

export const PROXY_PROTOCOLS: readonly ProxyProtocol[] = ["http", "https", "socks4", "socks5"];

export const PROXY_PROTOCOL_LABELS: Record<ProxyProtocol, string> = {
  http: "HTTP",
  https: "HTTPS",
  socks4: "SOCKS4 / 4A",
  socks5: "SOCKS5",
};

export function normalizeCountry(value?: string | null): string | null {
  const s = (value ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : null;
}

// Aceita hostname ou IPv4/IPv6 (remove colchetes de IPv6 ao armazenar)
export function normalizeHost(raw: string): string | null {
  const s = raw.trim().replace(/^\[(.+)\]$/, "$1");
  if (!s || s.length > 255) return null;
  if (/[\s@/?#\\]/.test(s)) return null;
  return s;
}

export function formatHostForUrl(host: string): string {
  return host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
}

export function maskHost(host: string): string {
  const h = host.trim();
  if (h.includes(".")) {
    const parts = h.split(".");
    if (parts.length >= 2) return `${parts[0]}.${parts[1]}.•••`;
  }
  return h.length > 8 ? `${h.slice(0, 4)}•••${h.slice(-2)}` : h;
}

export type ParsedProxy = {
  protocol?: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
};

const SCHEME_MAP: Record<string, ProxyProtocol> = {
  http: "http",
  https: "https",
  socks4: "socks4",
  socks4a: "socks4",
  socks5: "socks5",
  socks5h: "socks5",
};

function parsePort(raw: string): number | null {
  if (!/^\d{1,5}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null;
}

/**
 * Interpreta formatos comuns entregues por provedores de proxy:
 * - http://user:pass@host:port, https://..., socks5://..., socks5h://..., socks4://..., socks4a://...
 * - user:pass@host:port
 * - host:port:user:pass
 * - host:port / [ipv6]:port
 */
export function parseProxyString(raw: string): { ok: true; data: ParsedProxy } | { ok: false; error: string } {
  const s = raw.trim();
  if (!s) return { ok: false, error: "Informe os dados do proxy." };
  if (/[\r\n]/.test(s)) return { ok: false, error: "Use apenas uma linha para o endereço do proxy." };

  const schemeMatch = s.match(/^([a-zA-Z0-9+.-]+):\/\//);
  if (schemeMatch) {
    const proto = SCHEME_MAP[schemeMatch[1].toLowerCase()];
    if (!proto) return { ok: false, error: "Protocolo inválido. Use HTTP, HTTPS, SOCKS4 ou SOCKS5." };
    let u: URL;
    try {
      // Substitui esquema socks* por http para aproveitar o parser WHATWG de URL
      u = new URL(s.replace(/^([a-zA-Z0-9+.-]+):\/\//, "http://"));
    } catch {
      return { ok: false, error: "Formato de URL de proxy inválido." };
    }
    const host = normalizeHost(u.hostname);
    const port = parsePort(u.port);
    if (!host) return { ok: false, error: "Host do proxy inválido." };
    if (!port) return { ok: false, error: "Informe uma porta válida (1 a 65535)." };
    const username = u.username ? decodeURIComponent(u.username) : undefined;
    const password = u.password ? decodeURIComponent(u.password) : undefined;
    return { ok: true, data: { protocol: proto, host, port, ...(username ? { username } : {}), ...(password ? { password } : {}) } };
  }

  if (s.includes("@")) {
    let u: URL;
    try {
      u = new URL(`http://${s}`);
    } catch {
      return { ok: false, error: "Formato inválido. Use usuario:senha@host:porta." };
    }
    const host = normalizeHost(u.hostname);
    const port = parsePort(u.port);
    if (!host) return { ok: false, error: "Host do proxy inválido." };
    if (!port) return { ok: false, error: "Informe uma porta válida (1 a 65535)." };
    const username = u.username ? decodeURIComponent(u.username) : undefined;
    const password = u.password ? decodeURIComponent(u.password) : undefined;
    return { ok: true, data: { host, port, ...(username ? { username } : {}), ...(password ? { password } : {}) } };
  }

  // [ipv6]:porta ou [ipv6]:porta:usuario:senha
  const v6 = s.match(/^\[([^\]]+)\]:(\d{1,5})(?::([^:]*):(.*))?$/);
  if (v6) {
    const host = normalizeHost(v6[1]);
    const port = parsePort(v6[2]);
    if (!host || !port) return { ok: false, error: "Host ou porta IPv6 inválidos." };
    return {
      ok: true,
      data: {
        host,
        port,
        ...(v6[3] ? { username: v6[3] } : {}),
        ...(v6[4] ? { password: v6[4] } : {}),
      },
    };
  }

  const parts = s.split(":");
  if (parts.length === 2) {
    const host = normalizeHost(parts[0]);
    const port = parsePort(parts[1]);
    if (!host || !port) return { ok: false, error: "Use o formato host:porta." };
    return { ok: true, data: { host, port } };
  }
  if (parts.length >= 4) {
    const host = normalizeHost(parts[0]);
    const port = parsePort(parts[1]);
    const username = parts[2];
    const password = parts.slice(3).join(":");
    if (!host || !port) return { ok: false, error: "Use o formato host:porta:usuario:senha." };
    return {
      ok: true,
      data: {
        host,
        port,
        ...(username ? { username } : {}),
        ...(password ? { password } : {}),
      },
    };
  }

  return { ok: false, error: "Formato não reconhecido. Use host:porta, host:porta:usuario:senha ou URL com protocolo." };
}

export const proxyFieldsSchema = z.object({
  protocol: z.enum(["http", "https", "socks4", "socks5"]),
  host: z.string().trim().min(1, "Informe o host ou IP do proxy.").max(255),
  port: z.coerce.number().int().min(1, "Porta inválida.").max(65535, "Porta inválida."),
  username: z.string().max(255).optional().nullable(),
  password: z.string().max(255).optional().nullable(),
  country: z.string().trim().max(2).optional().nullable(),
});

export function validateProxyInput(input: {
  protocol: string;
  host: string;
  port: number | string;
  username?: string | null;
  password?: string | null;
  country?: string | null;
}): { ok: true; data: { protocol: ProxyProtocol; host: string; port: number; username: string | null; password: string | null; country: string | null } } | { ok: false; error: string } {
  const parsed = proxyFieldsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados do proxy inválidos." };
  }
  const host = normalizeHost(parsed.data.host);
  if (!host) return { ok: false, error: "Host ou IP do proxy inválido." };
  const rawCountry = (parsed.data.country ?? "").trim();
  const country = normalizeCountry(rawCountry);
  if (rawCountry && !country) return { ok: false, error: "País deve ter 2 letras (ex.: US, BR, PT)." };
  const username = parsed.data.username?.trim() || null;
  const password = parsed.data.password?.trim() || null;
  if (parsed.data.protocol === "socks4" && password) {
    return { ok: false, error: "O protocolo SOCKS4 não suporta senha (use apenas usuário/ident ou escolha SOCKS5)." };
  }
  return {
    ok: true,
    data: {
      protocol: parsed.data.protocol,
      host,
      port: parsed.data.port,
      username,
      password,
      country,
    },
  };
}
