import dns from "node:dns";
import { isIP, type LookupFunction } from "node:net";
import { SocksClient } from "socks";
import { Agent, buildConnector, fetch as undiciFetch, Pool, ProxyAgent, type Dispatcher } from "undici";
import { isPublicAddress } from "@/lib/ssrf";
import { formatHostForUrl } from "./parse";
import type { ProxyConfig, ProxyTarget } from "./types";

const CONNECT_TIMEOUT_MS = 15_000;
const TEST_TIMEOUT_MS = 12_000;

export class ProxyError extends Error {
  constructor(
    message: string,
    public readonly kind: "blocked" | "unavailable",
  ) {
    super(message);
    this.name = "ProxyError";
  }
}

export type ProxyTransportDeps = {
  /** Override apenas para testes locais automatizados com servidor proxy em loopback */
  allowPrivateHostForTests?: boolean;
  lookup?: LookupFunction;
};

function makeSafeLookup(deps: ProxyTransportDeps = {}): LookupFunction {
  const baseLookup = deps.lookup ?? dns.lookup;
  return (host, opts, cb) => {
    const clean = host.replace(/^\[|\]$/g, "");
    if (isIP(clean)) {
      if (!deps.allowPrivateHostForTests && !isPublicAddress(clean)) {
        return cb(new ProxyError("Endereço de proxy privado ou reservado bloqueado.", "blocked"), "", 0);
      }
      const family = clean.includes(":") ? 6 : 4;
      if (opts.all) {
        (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: clean, family }]);
      } else {
        cb(null, clean, family);
      }
      return;
    }
    baseLookup(clean, { all: true }, (err, addrs) => {
      if (err) return cb(err, "", 0);
      const list = Array.isArray(addrs) ? addrs : addrs ? [{ address: addrs, family: String(addrs).includes(":") ? 6 : 4 }] : [];
      if (!list.length || (!deps.allowPrivateHostForTests && list.some((a) => !isPublicAddress(a.address)))) {
        return cb(new ProxyError("Host do proxy resolveu para endereço privado ou reservado.", "blocked"), "", 0);
      }
      if (opts.all) {
        (cb as unknown as (e: null, a: typeof list) => void)(null, list);
      } else {
        cb(null, list[0].address, list[0].family);
      }
    });
  };
}

async function resolveSafeProxyIp(host: string, deps: ProxyTransportDeps = {}): Promise<string> {
  const lookup = makeSafeLookup(deps);
  return new Promise((resolve, reject) => {
    lookup(host, { all: false }, (err, address) => {
      const ip = Array.isArray(address) ? address[0]?.address : address;
      if (err || !ip) {
        return reject(
          err instanceof ProxyError
            ? err
            : new ProxyError("Não foi possível resolver o endereço do servidor proxy.", "unavailable"),
        );
      }
      resolve(ip);
    });
  });
}

function resolvePort(protocol: string, port: string): number {
  return port ? Number.parseInt(port, 10) : protocol === "http:" ? 80 : 443;
}

/**
 * Cria um Dispatcher Undici isolado para o proxy informado.
 * Garante DNS remoto (nunca resolve o domínio de destino localmente) e validação anti-SSRF do proxy.
 */
export async function createProxyDispatcher(target: ProxyTarget, deps: ProxyTransportDeps = {}): Promise<Dispatcher> {
  const safeLookup = makeSafeLookup(deps);

  if (target.protocol === "http" || target.protocol === "https") {
    // Valida antes de abrir pool; também fixa lookup seguro na conexão TCP com o proxy (anti-DNS-rebinding)
    await resolveSafeProxyIp(target.host, deps);
    const uri = `${target.protocol}://${formatHostForUrl(target.host)}:${target.port}`;
    const hasAuth = Boolean(target.username || target.password);
    const token = hasAuth
      ? `Basic ${Buffer.from(`${target.username ?? ""}:${target.password ?? ""}`).toString("base64")}`
      : undefined;

    return new ProxyAgent({
      uri,
      ...(token ? { token } : {}),
      proxyTunnel: true,
      proxyTls: { timeout: CONNECT_TIMEOUT_MS },
      requestTls: { timeout: CONNECT_TIMEOUT_MS },
      clientFactory: (origin, opts) => {
        const poolOpts = (opts ?? {}) as Pool.Options;
        return new Pool(origin, {
          ...poolOpts,
          connect: {
            ...(typeof poolOpts.connect === "object" && poolOpts.connect ? poolOpts.connect : {}),
            lookup: safeLookup,
          },
        });
      },
    });
  }

  // SOCKS4 / SOCKS4A / SOCKS5: resolve apenas o gateway proxy com trava anti-SSRF;
  // o destino final vai como hostname puro para resolução remota no proxy (sem vazamento DNS).
  const proxyIp = await resolveSafeProxyIp(target.host, deps);
  const tlsConnect = buildConnector({ timeout: CONNECT_TIMEOUT_MS });
  const socksType = target.protocol === "socks5" ? 5 : 4;

  const socksConnector: buildConnector.connector = (options, callback) => {
    const { protocol, hostname, port } = options;
    SocksClient.createConnection({
      command: "connect",
      timeout: CONNECT_TIMEOUT_MS,
      proxy: {
        ipaddress: proxyIp,
        port: target.port,
        type: socksType,
        ...(target.username ? { userId: target.username } : {}),
        ...(socksType === 5 && target.password ? { password: target.password } : {}),
      },
      destination: {
        host: hostname,
        port: resolvePort(protocol, port),
      },
    })
      .then(({ socket }) => {
        if (protocol !== "https:") {
          callback(null, socket.setNoDelay());
          return;
        }
        tlsConnect({ ...options, httpSocket: socket }, callback);
      })
      .catch((err) => {
        callback(err instanceof Error ? err : new Error("Falha SOCKS"), null);
      });
  };

  return new Agent({ connect: socksConnector });
}

/**
 * Executa uma função `fn` usando um `fetch` vinculado estritamente ao proxy configurado.
 * Nunca faz fallback para conexão direta; fecha o dispatcher ao terminar.
 */
export async function withProxyFetch<T>(
  config: ProxyConfig,
  fn: (proxiedFetch: typeof fetch) => Promise<T>,
  deps: ProxyTransportDeps = {},
): Promise<T> {
  if ("blocked" in config) {
    throw new ProxyError(config.blocked, "blocked");
  }
  const { target, requireRemoteDns } = config;
  if (requireRemoteDns && target.protocol === "socks4") {
    // SOCKS4 clássico (sem suporte garantido a 4A no servidor) pode rejeitar hostname remoto;
    // quando a política estrita de DNS remoto está ligada, exige SOCKS5, HTTP ou HTTPS.
    throw new ProxyError(
      "Protocolo SOCKS4 bloqueado pela política de DNS remoto estrito. Use SOCKS5, HTTP ou HTTPS.",
      "blocked",
    );
  }
  const dispatcher = await createProxyDispatcher(target, deps);
  const proxiedFetch: typeof fetch = (input, init) => {
    const reqInit = { ...(init ?? {}), dispatcher } as Parameters<typeof undiciFetch>[1];
    return undiciFetch(input as Parameters<typeof undiciFetch>[0], reqInit) as unknown as Promise<Response>;
  };
  try {
    return await fn(proxiedFetch);
  } finally {
    await dispatcher.close().catch(() => {});
  }
}

export type ProxyTestResult =
  | { ok: true; ip: string | null; country: string | null; latencyMs: number; metaReachable: boolean }
  | { ok: false; error: string };

/**
 * Testa conectividade de saída exclusivamente através do proxy (sem fallback direto).
 */
export async function testProxyTarget(
  target: ProxyTarget,
  opts: { requireRemoteDns?: boolean; deps?: ProxyTransportDeps; checkUrl?: string; metaUrl?: string } = {},
): Promise<ProxyTestResult> {
  const start = Date.now();
  const checkUrl = opts.checkUrl ?? "https://api.ipify.org?format=json";
  const metaUrl = opts.metaUrl ?? "https://graph.facebook.com/v27.0/me";
  try {
    return await withProxyFetch(
      { target, requireRemoteDns: opts.requireRemoteDns ?? false },
      async (pFetch) => {
        const res = await pFetch(checkUrl, {
          signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
          headers: { accept: "application/json" },
        });
        if (!res.ok) {
          return { ok: false, error: `Proxy respondeu com status ${res.status} ao verificar o IP de saída.` };
        }
        const latencyMs = Math.max(1, Date.now() - start);
        const body = (await res.json().catch(() => ({}))) as { ip?: unknown; country?: unknown };
        const ip = typeof body.ip === "string" ? body.ip : null;
        const country = typeof body.country === "string" && /^[A-Z]{2}$/i.test(body.country) ? body.country.toUpperCase() : null;

        let metaReachable = false;
        try {
          const m = await pFetch(metaUrl, { signal: AbortSignal.timeout(TEST_TIMEOUT_MS) });
          // Sem token a Meta devolve 400 OAuthException; isso prova que o túnel chegou à Graph API
          metaReachable = m.status < 500;
        } catch {
          metaReachable = false;
        }
        return { ok: true, ip, country, latencyMs, metaReachable };
      },
      opts.deps,
    );
  } catch (e) {
    if (e instanceof ProxyError) return { ok: false, error: e.message };
    return {
      ok: false,
      error: "Não foi possível conectar através deste proxy. Verifique host, porta, protocolo e credenciais.",
    };
  }
}
