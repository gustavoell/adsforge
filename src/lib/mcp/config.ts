// "Como conectar" block: what the user pastes into the assistant (without a key, the SUA_CHAVE placeholder stays)
export function mcpConfig(url: string, apiKey?: string | null): string {
  const server = { type: "http", url, headers: { Authorization: `Bearer ${apiKey || "SUA_CHAVE"}` } };
  return JSON.stringify({ mcpServers: { adsforge: server } }, null, 2);
}

// same server through the Claude Code command line
export const claudeCodeCommand = (url: string, apiKey?: string | null): string =>
  `claude mcp add --transport http adsforge ${url} --header "Authorization: Bearer ${apiKey || "SUA_CHAVE"}"`;
