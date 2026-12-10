import { META_API_VERSION } from "@/lib/meta/client";
import { withProxyFetch } from "@/lib/proxy/dispatcher";
import type { ProxyConfig } from "@/lib/proxy/types";

// Service Status (sidebar): the database responds and Meta's Graph API is reachable. Without a token Meta answers
// 400 (OAuth) to an anonymous call, which already proves it's up; 5xx or a network failure count as down.
export type Status = { banco: boolean; meta: boolean; nivel: "ok" | "parcial" | "fora"; texto: string; em: string };

const TIMEOUT_MS = 5000;

export async function checkService(
  pingDb: () => Promise<boolean>,
  fetchImpl: typeof fetch = fetch,
  now = new Date(),
  proxy?: ProxyConfig | null,
): Promise<Status> {
  const url = `https://graph.facebook.com/${META_API_VERSION}/me`;
  // the body is discarded: otherwise the (reused) proxy dispatcher connection stays tied to the response
  const ping = (f: typeof fetch) => f(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" })
    .then((r) => { r.body?.cancel().catch(() => {}); return r.status < 500; }, () => false);
  const meta = async () => {
    if (proxy && "blocked" in proxy) return false;
    if (proxy) return withProxyFetch(proxy, ping).catch(() => false);
    return ping(fetchImpl);
  };
  const [b, m] = await Promise.all([pingDb().catch(() => false), meta()]);
  const level = b && m ? "ok" : b || m ? "parcial" : "fora";
  const text =
    level === "ok"
      ? "Todos os sistemas operacionais"
      : level === "fora"
        ? "Serviço fora do ar"
        : b
          ? proxy && "blocked" in proxy
            ? "Sem proxy ativo para checar a Meta (anti-vazamento ativo)"
            : "Instabilidade na API da Meta"
          : "Instabilidade no banco de dados";
  return { banco: b, meta: m, nivel: level, texto: text, em: now.toISOString() };
}
