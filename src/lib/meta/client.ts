import { createHmac } from "node:crypto";
import { ProxyError, withProxyFetch } from "@/lib/proxy/dispatcher";
import type { ProxyConfig } from "@/lib/proxy/types";
export const META_API_VERSION = "v27.0";
const BASE = `https://graph.facebook.com/${META_API_VERSION}/`;
const GENERIC = "Erro ao falar com a Meta.";
const MAX_RETRIES = 3;
const MAX_PAGES = 100;
const USAGE_LIMIT = 75;
const DEFAULT_WAIT_MS = 60_000;
// the worker considers an item stuck for 10 min abandoned: no call may get close to that
const MAX_SLEEP_MS = 120_000; // each wait (throttle/backoff)
const MAX_TOTAL_SLEEP_MS = 240_000; // sum of the waits in one call
// rate limit released further away than this: fail now (the queue reschedules, another app takes over) instead of holding the call
const MAX_RATE_LIMIT_WAIT_MS = 60_000;
const TIMEOUT_MS = 90_000; // per request

export type MetaErrorKind = "auth" | "rate_limit" | "permission" | "invalid" | "temporary" | "unknown";

export class MetaError extends Error {
  constructor(
    message: string,
    public code: number,
    public kind: MetaErrorKind,
    public userMessage: string,
    public subcode?: number,
    public userTitle?: string, // Meta's error_user_title
    public raw?: string, // Meta's original message (error.message)
  ) {
    super(message);
    this.name = "MetaError";
  }
}

function kindOf(code: number, status: number): MetaErrorKind {
  if (code === 190 || code === 102) return "auth";
  if ([4, 17, 32, 613].includes(code) || (code >= 80000 && code <= 80014)) return "rate_limit";
  if (code === 10 || (code >= 200 && code <= 299)) return "permission";
  if (code === 100) return "invalid";
  if (code === 1 || code === 2 || status >= 500) return "temporary";
  return "unknown";
}

export type GraphOpts = {
  method?: "GET" | "POST" | "DELETE";
  params?: Record<string, unknown>;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  // app secret for appsecret_proof; default: process.env.META_APP_SECRET; null turns it off (calls with an app token)
  appSecret?: string | null;
  // the connection's outbound proxy (null/undefined = direct; { blocked } prevents a call without a proxy)
  proxy?: ProxyConfig | null;
};

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toParams(token: string, params: Record<string, unknown> = {}, appSecret: string | null | undefined = process.env.META_APP_SECRET) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    p.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  p.set("access_token", token);
  if (appSecret) p.set("appsecret_proof", createHmac("sha256", appSecret).update(token).digest("hex"));
  return p;
}

// Reads the usage headers and returns how long to wait (ms), or 0.
function usageWait(h: Headers): number {
  let wait = 0;
  try {
    const biz = h.get("x-business-use-case-usage");
    if (biz) {
      for (const arr of Object.values(JSON.parse(biz) as Record<string, Record<string, number>[]>)) {
        for (const u of arr) {
          const pct = Math.max(u.call_count ?? 0, u.total_cputime ?? 0, u.total_time ?? 0);
          if (pct >= USAGE_LIMIT) wait = Math.max(wait, u.estimated_time_to_regain_access > 0 ? u.estimated_time_to_regain_access * 60_000 : DEFAULT_WAIT_MS);
        }
      }
    }
    const acc = h.get("x-ad-account-usage");
    if (acc) {
      const a = JSON.parse(acc) as Record<string, number>;
      // reset_time_duration: seconds until the account usage resets (when Meta reports it)
      if (Number(a.acc_id_util_pct ?? 0) >= USAGE_LIMIT) wait = Math.max(wait, Number(a.reset_time_duration) > 0 ? Number(a.reset_time_duration) * 1000 : DEFAULT_WAIT_MS);
    }
    // app limit (calls with a user/app token): call, CPU and time percentages
    const app = h.get("x-app-usage");
    if (app) {
      const u = JSON.parse(app) as Record<string, number>;
      if (Math.max(u.call_count ?? 0, u.total_cputime ?? 0, u.total_time ?? 0) >= USAGE_LIMIT) wait = Math.max(wait, DEFAULT_WAIT_MS);
    }
  } catch {
    // malformed header: ignore
  }
  return wait;
}

async function request<T>(url: string, init: RequestInit | undefined, opts: GraphOpts): Promise<T> {
  if (opts.proxy && "blocked" in opts.proxy) {
    throw new MetaError(opts.proxy.blocked, 0, "invalid", opts.proxy.blocked);
  }
  const runOnce = (doFetch: typeof fetch) =>
    opts.proxy && !opts.fetchImpl
      ? withProxyFetch(opts.proxy, (proxiedFetch) => withTimeout(proxiedFetch, url, init))
      : withTimeout(doFetch, url, init);
  const doFetch = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  let budget = MAX_TOTAL_SLEEP_MS;
  const nap = async (ms: number) => {
    const d = Math.min(ms, MAX_SLEEP_MS, budget);
    budget -= d;
    if (d > 0) await sleep(d);
  };
  for (let attempt = 0; ; attempt++) {
    let err: MetaError;
    let headerWait = 0;
    try {
      const { res, text } = await runOnce(doFetch);
      let parsed: ({ error?: Record<string, unknown> } & Record<string, unknown>) | undefined = {};
      if (text) {
        try {
          parsed = JSON.parse(text) ?? {};
        } catch {
          parsed = undefined;
        }
      }
      if (res.ok && parsed === undefined) throw new MetaError("Resposta inválida da Meta", 0, "temporary", GENERIC);
      const body = parsed ?? {};
      if (res.ok && !body.error) {
        // after success it never throws (the write already happened): it only waits, within the limit
        const wait = usageWait(res.headers);
        if (wait > 0) await nap(wait);
        return body as T;
      }
      headerWait = usageWait(res.headers);
      const e = body.error ?? {};
      const code = Number(e.code ?? 0);
      const msg = typeof e.message === "string" ? e.message : "";
      err = new MetaError(
        `Meta ${code || res.status}: ${msg || GENERIC}`,
        code,
        kindOf(code, res.status),
        (typeof e.error_user_msg === "string" && e.error_user_msg) || msg || GENERIC,
        e.error_subcode === undefined ? undefined : Number(e.error_subcode),
        (typeof e.error_user_title === "string" && e.error_user_title) || undefined,
        msg || undefined,
      );
    } catch (e) {
      if (e instanceof MetaError) {
        err = e;
      } else if (e instanceof ProxyError) {
        err = new MetaError(
          e.message,
          0,
          e.kind === "blocked" ? "invalid" : "temporary",
          e.message,
        );
      } else if (opts.proxy) {
        // never propagates the raw message (may contain host/port/credentials or a URL with the token) nor falls back to direct
        const msg = "Falha ao conectar usando o proxy configurado. A chamada foi bloqueada para evitar vazamento de IP.";
        err = new MetaError("Falha ao falar com a Meta via proxy", 0, "temporary", msg);
      } else {
        // the original message may contain the URL (with the token): don't propagate it
        err = new MetaError("Falha de rede ao falar com a Meta", 0, "temporary", GENERIC);
      }
    }
    // a write with a temporary failure may already have been executed: don't retry (avoids duplicates)
    const idempotent = (init?.method ?? "GET") === "GET";
    const retryable = err.kind === "rate_limit" || (err.kind === "temporary" && idempotent);
    const backoff = Math.min(2000 * 2 ** attempt, MAX_SLEEP_MS);
    if (!retryable || attempt >= MAX_RETRIES || backoff > budget || (err.kind === "rate_limit" && headerWait > MAX_RATE_LIMIT_WAIT_MS)) throw err;
    // on rate limits, Meta says in the headers how long until release
    await nap(err.kind === "rate_limit" ? Math.max(backoff, headerWait) : backoff);
  }
}

// fetch + body read with a deadline; the race holds even if fetchImpl ignores the signal.
// Deadline exceeded = temporary (on a write the worker treats it as uncertain).
async function withTimeout(doFetch: typeof fetch, url: string, init: RequestInit | undefined) {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ac.abort();
      reject(new MetaError("Tempo esgotado falando com a Meta", 0, "temporary", GENERIC));
    }, TIMEOUT_MS);
  });
  const work = (async () => {
    const res = await doFetch(url, { ...init, signal: ac.signal });
    const text = (await res.text().catch(() => "")).trim();
    return { res, text };
  })();
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
    work.catch(() => {}); // avoids an unhandled rejection after the timeout
  }
}

export function graph<T>(token: string, path: string, opts: GraphOpts = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const p = toParams(token, opts.params, opts.appSecret);
  if (method === "GET") return request<T>(`${BASE}${path}?${p}`, undefined, opts);
  return request<T>(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: p.toString(),
  }, opts);
}

// incomplete: stopped at the MAX_PAGES cap with more pages at Meta (the list can't be used to conclude something disappeared)
export type Paged<T> = T[] & { incomplete?: true };

export async function graphPaged<T>(
  token: string,
  path: string,
  params: Record<string, unknown> = {},
  opts: Omit<GraphOpts, "method" | "params"> = {},
): Promise<Paged<T>> {
  const out: Paged<T> = [];
  let url: string | undefined = `${BASE}${path}?${toParams(token, params, opts.appSecret)}`;
  for (let i = 0; url && i < MAX_PAGES; i++) {
    const page: { data?: T[]; paging?: { next?: string } } = await request(url, undefined, opts);
    out.push(...(page.data ?? []));
    url = page.paging?.next;
    if (url) {
      let u: URL | undefined;
      try { u = new URL(url); } catch { /* invalid */ }
      if (u?.protocol !== "https:" || u.host !== "graph.facebook.com") {
        throw new MetaError("paging.next com host inesperado", 0, "unknown", GENERIC);
      }
    }
  }
  if (url) out.incomplete = true;
  return out;
}
