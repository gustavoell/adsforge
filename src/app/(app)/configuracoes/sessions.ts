// Active sessions (migration 0021): device label from the user_agent and the notice for a migration not yet applied.

export type UserSession = { id: string; user_agent: string | null; ip: string | null; criada_em: string; ultimo_uso: string; atual: boolean };

// order matters: Edge and Opera also say "Chrome", and Chrome also says "Safari"
const BROWSERS: [RegExp, string][] = [[/Edg\//, "Edge"], [/OPR\/|Opera/, "Opera"], [/Firefox\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"]];
const SYSTEMS: [RegExp, string][] = [[/iPhone|iPad|iPod/, "iOS"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X|Macintosh/, "macOS"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]];

export function parseDevice(ua: string | null): { browser: string; os: string; mobile: boolean } {
  const s = ua ?? "";
  const match = (list: [RegExp, string][]) => list.find(([re]) => re.test(s))?.[1];
  return { browser: match(BROWSERS) ?? "Navegador desconhecido", os: match(SYSTEMS) ?? "sistema desconhecido", mobile: /Mobi|iPhone|Android/.test(s) };
}

// missing function: PGRST202 (PostgREST cache) or 42883 (Postgres)
export const missingMigration = (e: { code?: string } | null | undefined) => e?.code === "PGRST202" || e?.code === "42883";
