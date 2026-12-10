import { createMcpHandler } from "@modelcontextprotocol/server";
import { authenticateKey, createMcpServer, markKeyUsed, type McpSession } from "@/lib/mcp/server";
import { admin } from "@/lib/supabase/admin";

// AdsForge MCP server (Streamable HTTP). Public in the proxy: authenticates with "Authorization: Bearer <key>",
// which is compared by sha256 against api_keys. Serves 2026-07-28 clients and, statelessly, those from the 2025 era.
const handler = createMcpHandler(({ authInfo }) => createMcpServer(admin(), authInfo?.extra?.session as McpSession), {
  responseMode: "json", // no notifications in the middle of the call, no SSE
  onerror: (e) => console.error("mcp:", e.message),
});

const deny = (status: number, error: string) =>
  Response.json({ error }, { status, headers: status === 401 ? { "WWW-Authenticate": 'Bearer realm="adsforge"' } : undefined });

async function handle(request: Request): Promise<Response> {
  const db = admin();
  const session = await authenticateKey(db, request.headers.get("authorization"));
  if (session === "sem-migracao") return deny(503, "Integrações indisponíveis: aplique a migração 0022.");
  if (!session) return deny(401, "Chave de acesso ausente, inválida ou revogada.");
  await markKeyUsed(db, session.keyId);
  // the AuthInfo token is the key id, never the key itself
  return handler.fetch(request, { authInfo: { token: session.keyId, clientId: session.keyId, scopes: session.scopes, extra: { session } } });
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
