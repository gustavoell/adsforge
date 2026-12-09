import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serieDiaria } from "@/lib/metricas";
import { MetaError } from "@/lib/meta/client";

const A1 = "30000000-0000-4000-8000-000000000001";
const PROXY = { protocol: "socks5", host: "1.2.3.4", port: 1080 };

const st = vi.hoisted(() => ({
  role: "gestor", allowed: new Set<string>(), timezone: "America/Sao_Paulo" as string | null,
  chamadas: [] as { path: string; params: Record<string, unknown>; opts: unknown }[],
  linhas: [] as unknown[], falha: null as Error | null, tokens: 0,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: st.role, allowedAccountIds: st.allowed }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { timezone: st.timezone } }) }) }) }) }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => { st.tokens++; return { token: "TOKEN", appSecret: "S", fb: "act_123", currency: "BRL", proxy: PROXY }; },
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graphPaged: async (_t: string, path: string, params: Record<string, unknown>, opts: unknown) => {
    st.chamadas.push({ path, params, opts });
    if (st.falha) throw st.falha;
    return st.linhas;
  },
}));

const { desempenhoConta } = await import("@/app/(app)/contas/desempenho-actions");

describe("serieDiaria", () => {
  it("preenche com 0 os dias sem entrega dos N dias que terminam ontem", () => {
    const s = serieDiaria([{ date_start: "2026-12-06", spend: "12.5", impressions: "1000", clicks: "20" }], 3, "2026-12-09");
    expect(s.pontos).toEqual([
      { dia: "2026-12-06", investimento: 12.5, impressoes: 1000, cliques: 20, resultados: 0 },
      { dia: "2026-12-07", investimento: 0, impressoes: 0, cliques: 0, resultados: 0 },
      { dia: "2026-12-08", investimento: 0, impressoes: 0, cliques: 0, resultados: 0 },
    ]);
    expect(s.resultado).toBeNull();
  });

  it("não descarta dia devolvido pela Meta fora do intervalo calculado (fuso divergente)", () => {
    const s = serieDiaria([{ date_start: "2026-12-09", spend: "1" }], 2, "2026-12-09");
    expect(s.pontos.map((p) => [p.dia, p.investimento])).toEqual([["2026-12-07", 0], ["2026-12-08", 0], ["2026-12-09", 1]]);
  });

  it("resultado do período segue a regra da tela Métricas (compra antes de cadastro) e conta só esse evento por dia", () => {
    const s = serieDiaria([
      { date_start: "2026-12-07", actions: [{ action_type: "lead", value: "9" }] },
      { date_start: "2026-12-08", actions: [{ action_type: "omni_purchase", value: "2" }, { action_type: "lead", value: "4" }] },
    ], 2, "2026-12-09");
    expect(s.resultado).toBe("Compras");
    expect(s.pontos.map((p) => p.resultados)).toEqual([0, 2]);
    expect(serieDiaria([{ date_start: "2026-12-08", actions: [{ action_type: "lead", value: "3" }] }], 1, "2026-12-09"))
      .toMatchObject({ resultado: "Cadastros", pontos: [{ resultados: 3 }] });
  });

  it("vira de mês e de ano sem pular dia", () => {
    expect(serieDiaria([], 3, "2027-01-02").pontos.map((p) => p.dia)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });
});

describe("desempenhoConta", () => {
  beforeEach(() => {
    st.role = "gestor"; st.allowed = new Set([A1]); st.timezone = "America/Sao_Paulo";
    st.chamadas = []; st.linhas = []; st.falha = null; st.tokens = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("recusa conta que o membro não pode ver, sem pedir token nem chamar a Meta", async () => {
    st.allowed = new Set();
    expect(await desempenhoConta(A1, 7)).toEqual({ ok: false, error: "Sem permissão nesta conta." });
    expect(st.tokens).toBe(0);
    expect(st.chamadas).toEqual([]);
  });

  it("recusa período fora de 7/14/30 e id inválido", async () => {
    expect(await desempenhoConta(A1, 90 as 30)).toMatchObject({ ok: false });
    expect(await desempenhoConta("abc", 7)).toMatchObject({ ok: false });
    expect(st.chamadas).toEqual([]);
  });

  it("pede insights diários do preset escolhido pelo proxy da conta e devolve os pontos", async () => {
    st.linhas = [{ date_start: "2026-12-07", spend: "5", impressions: "100", clicks: "3" }];
    const r = await desempenhoConta(A1, 7);
    expect(st.chamadas).toEqual([{
      path: "act_123/insights",
      params: { fields: "spend,impressions,clicks,actions", time_increment: 1, date_preset: "last_7d", limit: 100 },
      opts: { appSecret: "S", proxy: PROXY },
    }]);
    if (!r.ok) throw new Error(r.error);
    expect(r.pontos).toHaveLength(7);
    expect(r.pontos[0].dia).toBe("2026-12-02");
    expect(r.pontos.at(-1)!.dia).toBe("2026-12-08");
    expect(r.pontos.find((p) => p.dia === "2026-12-07")).toMatchObject({ investimento: 5, impressoes: 100, cliques: 3 });
  });

  it("conta o \"hoje\" no fuso da conta", async () => {
    vi.setSystemTime(new Date("2026-12-09T01:00:00Z")); // ainda dia 8 em São Paulo
    const r = await desempenhoConta(A1, 14);
    expect(st.chamadas[0].params.date_preset).toBe("last_14d");
    expect(r.ok && r.pontos.at(-1)!.dia).toBe("2026-12-07");
  });

  it("erro da Meta vira mensagem em português", async () => {
    st.falha = new MetaError("Meta 190", 190, "auth", "x");
    expect(await desempenhoConta(A1, 30)).toEqual({ ok: false, error: "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook." });
  });
});
