import { META_API_VERSION } from "@/lib/meta/client";
import { withProxyFetch } from "@/lib/proxy/dispatcher";
import type { ProxyConfig } from "@/lib/proxy/types";

// Status do Serviço (menu lateral): o banco responde e a Graph API da Meta é alcançável. Sem token: a Meta responde
// 400 (OAuth) a uma chamada anônima, e isso já prova que ela está no ar; 5xx ou falha de rede contam como fora.
export type Status = { banco: boolean; meta: boolean; nivel: "ok" | "parcial" | "fora"; texto: string; em: string };

const PRAZO_MS = 5000;

export async function checarServico(
  banco: () => Promise<boolean>,
  fetchImpl: typeof fetch = fetch,
  agora = new Date(),
  proxy?: ProxyConfig | null,
): Promise<Status> {
  const url = `https://graph.facebook.com/${META_API_VERSION}/me`;
  // o corpo é descartado: sem isso a conexão do dispatcher de proxy (reaproveitado) fica presa à resposta
  const ping = (f: typeof fetch) => f(url, { signal: AbortSignal.timeout(PRAZO_MS), cache: "no-store" })
    .then((r) => { r.body?.cancel().catch(() => {}); return r.status < 500; }, () => false);
  const meta = async () => {
    if (proxy && "blocked" in proxy) return false;
    if (proxy) return withProxyFetch(proxy, ping).catch(() => false);
    return ping(fetchImpl);
  };
  const [b, m] = await Promise.all([banco().catch(() => false), meta()]);
  const nivel = b && m ? "ok" : b || m ? "parcial" : "fora";
  const texto =
    nivel === "ok"
      ? "Todos os sistemas operacionais"
      : nivel === "fora"
        ? "Serviço fora do ar"
        : b
          ? proxy && "blocked" in proxy
            ? "Sem proxy ativo para checar a Meta (anti-vazamento ativo)"
            : "Instabilidade na API da Meta"
          : "Instabilidade no banco de dados";
  return { banco: b, meta: m, nivel, texto, em: agora.toISOString() };
}
