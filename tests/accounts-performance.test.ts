import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailySeries } from "@/lib/metrics";
import { MetaError } from "@/lib/meta/client";

const A1 = "30000000-0000-4000-8000-000000000001";
const PROXY = { protocol: "socks5", host: "1.2.3.4", port: 1080 };

const st = vi.hoisted(() => ({
  role: "gestor", allowed: new Set<string>(), timezone: "America/Sao_Paulo" as string | null,
  calls: [] as { path: string; params: Record<string, unknown>; opts: unknown }[],
  rows: [] as unknown[], failure: null as Error | null, tokens: 0,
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
    st.calls.push({ path, params, opts });
    if (st.failure) throw st.failure;
    return st.rows;
  },
}));

const { accountPerformance } = await import("@/app/(app)/contas/performance-actions");

describe("dailySeries", () => {
  it("fills with 0 the days without delivery among the N days ending yesterday", () => {
    const s = dailySeries([{ date_start: "2026-12-06", spend: "12.5", impressions: "1000", clicks: "20" }], 3, "2026-12-09");
    expect(s.points).toEqual([
      { dia: "2026-12-06", investimento: 12.5, impressoes: 1000, cliques: 20, resultados: 0 },
      { dia: "2026-12-07", investimento: 0, impressoes: 0, cliques: 0, resultados: 0 },
      { dia: "2026-12-08", investimento: 0, impressoes: 0, cliques: 0, resultados: 0 },
    ]);
    expect(s.result).toBeNull();
  });

  it("does not drop a day returned by Meta outside the computed range (diverging timezone)", () => {
    const s = dailySeries([{ date_start: "2026-12-09", spend: "1" }], 2, "2026-12-09");
    expect(s.points.map((p) => [p.dia, p.investimento])).toEqual([["2026-12-07", 0], ["2026-12-08", 0], ["2026-12-09", 1]]);
  });

  it("period result follows the Metrics screen rule (purchase before lead) and counts only that event per day", () => {
    const s = dailySeries([
      { date_start: "2026-12-07", actions: [{ action_type: "lead", value: "9" }] },
      { date_start: "2026-12-08", actions: [{ action_type: "omni_purchase", value: "2" }, { action_type: "lead", value: "4" }] },
    ], 2, "2026-12-09");
    expect(s.result).toBe("Compras");
    expect(s.points.map((p) => p.resultados)).toEqual([0, 2]);
    expect(dailySeries([{ date_start: "2026-12-08", actions: [{ action_type: "lead", value: "3" }] }], 1, "2026-12-09"))
      .toMatchObject({ result: "Cadastros", points: [{ resultados: 3 }] });
  });

  it("crosses month and year without skipping a day", () => {
    expect(dailySeries([], 3, "2027-01-02").points.map((p) => p.dia)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });
});

describe("accountPerformance", () => {
  beforeEach(() => {
    st.role = "gestor"; st.allowed = new Set([A1]); st.timezone = "America/Sao_Paulo";
    st.calls = []; st.rows = []; st.failure = null; st.tokens = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("rejects an account the member cannot see, without requesting a token or calling Meta", async () => {
    st.allowed = new Set();
    expect(await accountPerformance(A1, 7)).toEqual({ ok: false, error: "Sem permissão nesta conta." });
    expect(st.tokens).toBe(0);
    expect(st.calls).toEqual([]);
  });

  it("rejects a period other than 7/14/30 and an invalid id", async () => {
    expect(await accountPerformance(A1, 90 as 30)).toMatchObject({ ok: false });
    expect(await accountPerformance("abc", 7)).toMatchObject({ ok: false });
    expect(st.calls).toEqual([]);
  });

  it("requests daily insights for the chosen preset through the account proxy and returns the points", async () => {
    st.rows = [{ date_start: "2026-12-07", spend: "5", impressions: "100", clicks: "3" }];
    const r = await accountPerformance(A1, 7);
    expect(st.calls).toEqual([{
      path: "act_123/insights",
      params: { fields: "spend,impressions,clicks,actions", time_increment: 1, date_preset: "last_7d", limit: 100 },
      opts: { appSecret: "S", proxy: PROXY },
    }]);
    if (!r.ok) throw new Error(r.error);
    expect(r.points).toHaveLength(7);
    expect(r.points[0].dia).toBe("2026-12-02");
    expect(r.points.at(-1)!.dia).toBe("2026-12-08");
    expect(r.points.find((p) => p.dia === "2026-12-07")).toMatchObject({ investimento: 5, impressoes: 100, cliques: 3 });
  });

  it("counts \"today\" in the account timezone", async () => {
    vi.setSystemTime(new Date("2026-12-09T01:00:00Z")); // still the 8th in São Paulo
    const r = await accountPerformance(A1, 14);
    expect(st.calls[0].params.date_preset).toBe("last_14d");
    expect(r.ok && r.points.at(-1)!.dia).toBe("2026-12-07");
  });

  it("Meta error becomes a Portuguese message", async () => {
    st.failure = new MetaError("Meta 190", 190, "auth", "x");
    expect(await accountPerformance(A1, 30)).toEqual({ ok: false, error: "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook." });
  });
});
