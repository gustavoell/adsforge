// Sessões Ativas (migração 0021): rótulo do aparelho a partir do user_agent e o aviso de migração ainda não aplicada.

export type Sessao = { id: string; user_agent: string | null; ip: string | null; criada_em: string; ultimo_uso: string; atual: boolean };

// ordem importa: Edge e Opera também dizem "Chrome", e o Chrome também diz "Safari"
const NAVEGADORES: [RegExp, string][] = [[/Edg\//, "Edge"], [/OPR\/|Opera/, "Opera"], [/Firefox\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"]];
const SISTEMAS: [RegExp, string][] = [[/iPhone|iPad|iPod/, "iOS"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X|Macintosh/, "macOS"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]];

export function dispositivo(ua: string | null): { navegador: string; sistema: string; celular: boolean } {
  const s = ua ?? "";
  const achar = (lista: [RegExp, string][]) => lista.find(([re]) => re.test(s))?.[1];
  return { navegador: achar(NAVEGADORES) ?? "Navegador desconhecido", sistema: achar(SISTEMAS) ?? "sistema desconhecido", celular: /Mobi|iPhone|Android/.test(s) };
}

// função ausente: PGRST202 (cache do PostgREST) ou 42883 (Postgres)
export const semMigracao = (e: { code?: string } | null | undefined) => e?.code === "PGRST202" || e?.code === "42883";
