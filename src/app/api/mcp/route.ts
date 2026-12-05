import { createMcpHandler } from "@modelcontextprotocol/server";
import { autenticar, criarServidor, marcarUso, type Sessao } from "@/lib/mcp/servidor";
import { admin } from "@/lib/supabase/admin";

// Servidor MCP do AdsForge (Streamable HTTP). Público no proxy: autentica por "Authorization: Bearer <chave>",
// que é comparada pelo sha256 com api_keys. Atende clientes 2026-07-28 e, sem estado, os da era 2025.
const handler = createMcpHandler(({ authInfo }) => criarServidor(admin(), authInfo?.extra?.sessao as Sessao), {
  responseMode: "json", // só leituras rápidas: sem notificações no meio da chamada, sem SSE
  onerror: (e) => console.error("mcp:", e.message),
});

const negado = (status: number, error: string) =>
  Response.json({ error }, { status, headers: status === 401 ? { "WWW-Authenticate": 'Bearer realm="adsforge"' } : undefined });

async function atender(request: Request): Promise<Response> {
  const db = admin();
  const sessao = await autenticar(db, request.headers.get("authorization"));
  if (sessao === "sem-migracao") return negado(503, "Integrações indisponíveis: aplique a migração 0022.");
  if (!sessao) return negado(401, "Chave de acesso ausente, inválida ou revogada.");
  await marcarUso(db, sessao.keyId);
  // o token do AuthInfo é o id da chave, nunca a chave
  return handler.fetch(request, { authInfo: { token: sessao.keyId, clientId: sessao.keyId, scopes: ["leitura"], extra: { sessao } } });
}

export const POST = atender;
export const GET = atender;
export const DELETE = atender;
