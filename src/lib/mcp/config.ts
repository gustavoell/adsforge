// Bloco "Como conectar": o que o usuário cola no assistente (sem chave, fica o marcador SUA_CHAVE)
export function configMcp(url: string, chave?: string | null): string {
  const servidor = { type: "http", url, headers: { Authorization: `Bearer ${chave || "SUA_CHAVE"}` } };
  return JSON.stringify({ mcpServers: { adsforge: servidor } }, null, 2);
}

// mesmo servidor pela linha de comando do Claude Code
export const comandoClaudeCode = (url: string, chave?: string | null): string =>
  `claude mcp add --transport http adsforge ${url} --header "Authorization: Bearer ${chave || "SUA_CHAVE"}"`;
