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
// o worker considera abandonado um item parado há 10 min: nenhuma chamada pode passar perto disso
const MAX_SLEEP_MS = 120_000; // cada espera (throttle/backoff)
const MAX_TOTAL_SLEEP_MS = 240_000; // soma das esperas numa chamada
// limite de chamadas com liberação mais distante que isso: falha já (fila reagenda, outro app assume) em vez de prender a chamada
const MAX_RATE_LIMIT_WAIT_MS = 60_000;
const TIMEOUT_MS = 90_000; // por requisição

export type MetaErrorKind = "auth" | "rate_limit" | "permission" | "invalid" | "temporary" | "unknown";

export class MetaError extends Error {
  constructor(
    message: string,
    public code: number,
    public kind: MetaErrorKind,
    public userMessage: string,
    public subcode?: number,
    public userTitle?: string, // error_user_title da Meta
    public raw?: string, // mensagem original da Meta (error.message)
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
  // segredo do app para o appsecret_proof; padrão: process.env.META_APP_SECRET; null desliga (chamadas com token de app)
  appSecret?: string | null;
  // proxy de saída da conexão (null/undefined = direto; { blocked } impede chamada sem proxy)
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

// Lê os cabeçalhos de uso e devolve quanto esperar (ms), ou 0.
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
      // reset_time_duration: segundos até o uso da conta zerar (quando a Meta informa)
      if (Number(a.acc_id_util_pct ?? 0) >= USAGE_LIMIT) wait = Math.max(wait, Number(a.reset_time_duration) > 0 ? Number(a.reset_time_duration) * 1000 : DEFAULT_WAIT_MS);
    }
    // limite do app (chamadas com token de usuário/app): percentuais de chamadas, CPU e tempo
    const app = h.get("x-app-usage");
    if (app) {
      const u = JSON.parse(app) as Record<string, number>;
      if (Math.max(u.call_count ?? 0, u.total_cputime ?? 0, u.total_time ?? 0) >= USAGE_LIMIT) wait = Math.max(wait, DEFAULT_WAIT_MS);
    }
  } catch {
    // cabeçalho malformado: ignora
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
        // depois do sucesso nunca lança (a escrita já aconteceu): só espera, dentro do limite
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
        // nunca propaga mensagem bruta (pode conter host/porta/credencial ou URL com token) nem faz fallback direto
        const msg = "Falha ao conectar usando o proxy configurado. A chamada foi bloqueada para evitar vazamento de IP.";
        err = new MetaError("Falha ao falar com a Meta via proxy", 0, "temporary", msg);
      } else {
        // a mensagem original pode conter a URL (com token): não propaga
        err = new MetaError("Falha de rede ao falar com a Meta", 0, "temporary", GENERIC);
      }
    }
    // escrita com falha temporária pode já ter sido executada: não repete (evita duplicar)
    const idempotent = (init?.method ?? "GET") === "GET";
    const retryable = err.kind === "rate_limit" || (err.kind === "temporary" && idempotent);
    const backoff = Math.min(2000 * 2 ** attempt, MAX_SLEEP_MS);
    if (!retryable || attempt >= MAX_RETRIES || backoff > budget || (err.kind === "rate_limit" && headerWait > MAX_RATE_LIMIT_WAIT_MS)) throw err;
    // no limite de chamadas, a Meta diz nos cabeçalhos quanto falta para liberar
    await nap(err.kind === "rate_limit" ? Math.max(backoff, headerWait) : backoff);
  }
}

// fetch + leitura do corpo com prazo; o race vale mesmo se o fetchImpl ignorar o signal.
// Prazo estourado = temporary (numa escrita o worker trata como incerto).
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
    work.catch(() => {}); // evita rejeição não tratada depois do timeout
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

// incompleto: parou no teto de MAX_PAGES com mais páginas na Meta (a lista não serve para concluir que algo sumiu)
export type Paginado<T> = T[] & { incompleto?: true };

export async function graphPaged<T>(
  token: string,
  path: string,
  params: Record<string, unknown> = {},
  opts: Omit<GraphOpts, "method" | "params"> = {},
): Promise<Paginado<T>> {
  const out: Paginado<T> = [];
  let url: string | undefined = `${BASE}${path}?${toParams(token, params, opts.appSecret)}`;
  for (let i = 0; url && i < MAX_PAGES; i++) {
    const page: { data?: T[]; paging?: { next?: string } } = await request(url, undefined, opts);
    out.push(...(page.data ?? []));
    url = page.paging?.next;
    if (url) {
      let u: URL | undefined;
      try { u = new URL(url); } catch { /* inválida */ }
      if (u?.protocol !== "https:" || u.host !== "graph.facebook.com") {
        throw new MetaError("paging.next com host inesperado", 0, "unknown", GENERIC);
      }
    }
  }
  if (url) out.incompleto = true;
  return out;
}
