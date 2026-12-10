import { createHash } from "node:crypto";
import dns from "node:dns";
import { isIP, type LookupFunction } from "node:net";
import { SocksClient } from "socks";
import { Agent, buildConnector, fetch as undiciFetch, Pool, ProxyAgent, type Dispatcher } from "undici";
import { isPublicAddress } from "@/lib/ssrf";
import { formatHostForUrl } from "./parse";
import type { ProxyConfig, ProxyTarget } from "./types";

const CONNECT_TIMEOUT_MS = 15_000;
const TEST_TIMEOUT_MS = 12_000;
const CACHE_IDLE_MS = 60_000;
// max lifetime even under continuous use: the SOCKS proxy IP (pinned at creation) and the HTTP proxy DNS get resolved and checked again
const CACHE_MAX_AGE_MS = 10 * 60_000;
const CACHE_MAX = 32;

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
  /** Override only for automated local tests with a loopback proxy server */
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
 * Creates an isolated Undici Dispatcher for the given proxy.
 * Guarantees remote DNS (never resolves the destination domain locally) and anti-SSRF validation of the proxy.
 */
export async function createProxyDispatcher(target: ProxyTarget, deps: ProxyTransportDeps = {}): Promise<Dispatcher> {
  const safeLookup = makeSafeLookup(deps);

  if (target.protocol === "http" || target.protocol === "https") {
    // Validates before opening the pool; also pins the safe lookup on the TCP connection to the proxy (anti-DNS-rebinding)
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

  // SOCKS4 / SOCKS4A / SOCKS5: resolves only the proxy gateway with the anti-SSRF guard;
  // the final destination goes as a plain hostname for remote resolution at the proxy (no DNS leak).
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

type CacheEntry = { dispatcher: Promise<Dispatcher>; activeCount: number; createdAt: number; timer?: ReturnType<typeof setTimeout> };
const cache = new Map<string, CacheEntry>();

// the password only goes inside the hash: the key never carries a plaintext credential
function cacheKeyOf(target: ProxyTarget, deps: ProxyTransportDeps): string {
  const parts = [target.protocol, target.host, target.port, target.username ?? "", target.password ?? "", Boolean(deps.allowPrivateHostForTests)];
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function discard(key: string, e: CacheEntry) {
  if (cache.get(key) === e) cache.delete(key);
  clearTimeout(e.timer);
  e.dispatcher.then((d) => d.close()).catch(() => {});
}

type Lease = { dispatcher: Promise<Dispatcher>; release: () => void };

function uncachedLease(target: ProxyTarget, deps: ProxyTransportDeps): Lease {
  const dispatcher = createProxyDispatcher(target, deps);
  return { dispatcher, release: () => void dispatcher.then((d) => d.close()).catch(() => {}) };
}

/**
 * Lends the proxy's dispatcher, reusing connections (tunnel/TLS) between calls with the same configuration.
 * The anti-SSRF check stays per connection: HTTP/HTTPS resolves the proxy through the safe lookup on every new socket
 * and SOCKS uses the IP validated at creation (renewed every CACHE_MAX_AGE_MS). Idle for CACHE_IDLE_MS, it closes.
 */
function borrow(target: ProxyTarget, deps: ProxyTransportDeps): Lease {
  // an injected lookup doesn't fit in the key
  if (deps.lookup) return uncachedLease(target, deps);
  const key = cacheKeyOf(target, deps);
  let e = cache.get(key);
  if (e && Date.now() - e.createdAt > CACHE_MAX_AGE_MS) {
    // retire: leaves the cache now and closes when the last lease is returned
    cache.delete(key);
    if (e.activeCount === 0) discard(key, e);
    e = undefined;
  }
  if (e) {
    clearTimeout(e.timer);
    e.timer = undefined;
    cache.delete(key); // reinsert at the end: the Map order becomes usage order
  } else {
    if (cache.size >= CACHE_MAX) {
      const idle = [...cache].find(([, x]) => x.activeCount === 0);
      if (!idle) return uncachedLease(target, deps);
      discard(...idle);
    }
    const fresh: CacheEntry = { dispatcher: createProxyDispatcher(target, deps), activeCount: 0, createdAt: Date.now() };
    fresh.dispatcher.catch(() => { if (cache.get(key) === fresh) cache.delete(key); });
    e = fresh;
  }
  cache.set(key, e);
  const entry = e;
  entry.activeCount++;
  let released = false;
  return {
    dispatcher: entry.dispatcher,
    release: () => {
      if (released) return;
      released = true;
      entry.activeCount--;
      if (entry.activeCount > 0) return;
      if (cache.get(key) !== entry) return discard(key, entry);
      entry.timer = setTimeout(() => discard(key, entry), CACHE_IDLE_MS);
      entry.timer.unref?.();
    },
  };
}

/** Closes and forgets every cached dispatcher (those in use finish their pending requests first). */
export async function closeCachedDispatchers(): Promise<void> {
  const all = [...cache];
  cache.clear();
  await Promise.all(all.map(([, e]) => {
    clearTimeout(e.timer);
    return e.dispatcher.then((d) => d.close()).catch(() => {});
  }));
}

function checkConfig(config: ProxyConfig): ProxyTarget {
  if ("blocked" in config) {
    throw new ProxyError(config.blocked, "blocked");
  }
  const { target, requireRemoteDns } = config;
  if (requireRemoteDns && target.protocol === "socks4") {
    // classic SOCKS4 (no guaranteed 4A support on the server) may reject a remote hostname;
    // when the strict remote DNS policy is on, require SOCKS5, HTTP or HTTPS.
    throw new ProxyError(
      "Protocolo SOCKS4 bloqueado pela política de DNS remoto estrito. Use SOCKS5, HTTP ou HTTPS.",
      "blocked",
    );
  }
  return target;
}

async function withDispatcher<T>(
  lease: Lease,
  fn: (proxiedFetch: typeof fetch) => Promise<T>,
): Promise<T> {
  try {
    const dispatcher = await lease.dispatcher;
    const proxiedFetch: typeof fetch = (input, init) => {
      const reqInit = { ...(init ?? {}), dispatcher } as Parameters<typeof undiciFetch>[1];
      return undiciFetch(input as Parameters<typeof undiciFetch>[0], reqInit) as unknown as Promise<Response>;
    };
    return await fn(proxiedFetch);
  } finally {
    lease.release();
  }
}

/**
 * Runs `fn` with a `fetch` strictly bound to the configured proxy.
 * Never falls back to a direct connection; the dispatcher is cached per configuration (see `borrow`).
 */
export async function withProxyFetch<T>(
  config: ProxyConfig,
  fn: (proxiedFetch: typeof fetch) => Promise<T>,
  deps: ProxyTransportDeps = {},
): Promise<T> {
  const target = checkConfig(config);
  return withDispatcher(borrow(target, deps), fn);
}

export type ProxyTestResult =
  | { ok: true; ip: string | null; country: string | null; latencyMs: number; metaReachable: boolean }
  | { ok: false; error: string };

/**
 * Tests outbound connectivity exclusively through the proxy (no direct fallback).
 * Uses a fresh dispatcher, outside the cache: the test measures and proves a connection from scratch.
 */
export async function testProxyTarget(
  target: ProxyTarget,
  opts: { requireRemoteDns?: boolean; deps?: ProxyTransportDeps; checkUrl?: string; metaUrl?: string } = {},
): Promise<ProxyTestResult> {
  const start = Date.now();
  const checkUrl = opts.checkUrl ?? "https://api.ipify.org?format=json";
  const metaUrl = opts.metaUrl ?? "https://graph.facebook.com/v27.0/me";
  try {
    const config: ProxyConfig = { target, requireRemoteDns: opts.requireRemoteDns ?? false };
    return await withDispatcher(
      uncachedLease(checkConfig(config), opts.deps ?? {}),
      async (pFetch): Promise<ProxyTestResult> => {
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
          // Without a token Meta returns 400 OAuthException; that proves the tunnel reached the Graph API
          metaReachable = m.status < 500;
        } catch {
          metaReachable = false;
        }
        return { ok: true, ip, country, latencyMs, metaReachable };
      },
    );
  } catch (e) {
    if (e instanceof ProxyError) return { ok: false, error: e.message };
    return {
      ok: false,
      error: "Não foi possível conectar através deste proxy. Verifique host, porta, protocolo e credenciais.",
    };
  }
}
