import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import type { BulkConfig } from "@/lib/bulk/schema";

// fake database (await on the builder, like Supabase): `.in` filters the rows and is recorded
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, queries: [] as { table: string; ids: unknown[] }[] }));
const meta = vi.hoisted(() => ({ graph: (() => {}) as (...a: unknown[]) => Promise<unknown> }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
// a preview that gets past the schema stops here: the test only looks at validation
vi.mock("@/lib/bulk/ctx", () => ({ loadCtx: async () => { throw new Error("passou do schema"); } }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/meta/account-token", () => ({ accountToken: async () => ({ token: "t", appSecret: undefined, fb: "act_1", currency: "BRL" }) }));
vi.mock("@/lib/meta/client", async (orig) => ({ ...(await orig<typeof import("@/lib/meta/client")>()), graph: (...a: unknown[]) => meta.graph(...a) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      let rows = db.tables[table] ?? [];
      const b = {
        select: () => b,
        in: (col: string, ids: unknown[]) => { db.queries.push({ table, ids }); rows = rows.filter((l) => ids.includes(l[col])); return b; },
        eq: (col: string, v: unknown) => { rows = rows.filter((l) => l[col] === v); return b; },
        is: () => b,
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => ok({ data: rows, error: null }),
      };
      return b;
    },
  }),
}));

const { previewJob, publishJob, searchGeo, checkTokens } = await import("@/app/(app)/criar-campanha/actions");

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
beforeEach(() => { db.queries.length = 0; });

describe("checkTokens", () => {
  db.tables = {
    ad_accounts: [{ id: A, connection_id: "c-valido" }, { id: B, connection_id: "c-antigo" }],
    connections: [{ id: "c-valido", name: "Perfil B", status: "active", token_expires_at: "2999-01-01T00:00:00Z" }, { id: "c-antigo", name: "Perfil Antigo", status: "expired", token_expires_at: null }],
  };
  it("checks only the profiles of the chosen accounts", async () => {
    expect(await checkTokens([A])).toEqual({ ok: true });
    expect(db.queries).toEqual([{ table: "ad_accounts", ids: [A] }, { table: "connections", ids: ["c-valido"] }]);
    expect(await checkTokens([A, B])).toEqual({ ok: false, error: "Perfil “Perfil Antigo” vencido; reconecte em Perfis Facebook." });
  });
  it("without accounts it queries nothing; a non-uuid id is rejected", async () => {
    expect(await checkTokens([])).toEqual({ ok: true });
    expect(db.queries).toEqual([]);
    expect((await checkTokens(["act_1"])).ok).toBe(false);
  });
});

describe("searchGeo", () => {
  it("if Meta rejects 'neighborhood', retries the search without neighborhoods", async () => {
    const types: unknown[] = [];
    meta.graph = async (...a) => {
      const p = (a[2] as { params: { location_types: string[] } }).params.location_types;
      types.push(p);
      if (p.includes("neighborhood")) throw new MetaError("Meta 100: Invalid parameter", 100, "invalid", "x");
      return { data: [{ key: "BR", name: "Brasil", type: "country", country_code: "BR" }] };
    };
    expect(await searchGeo(A, "bra")).toEqual({ ok: true, results: [{ key: "country:BR", name: "Brasil", title: "Brasil", detail: "País", country: "BR" }] });
    expect(types).toEqual([["country", "region", "city", "neighborhood"], ["country", "region", "city"]]);
  });
  it("other errors do not retry", async () => {
    let n = 0;
    meta.graph = async () => { n++; throw new MetaError("Meta 190: x", 190, "auth", "x"); };
    expect(await searchGeo(A, "bra")).toEqual({ ok: false, error: "O token do perfil expirou ou é inválido; reconecte em Perfis Facebook." });
    expect(n).toBe(1);
  });
});

describe("previewJob and publishJob: the draft keeps what the screen shows", () => {
  const C = "00000000-0000-4000-8000-00000000000c", JOB = "00000000-0000-4000-8000-0000000000f1";
  const cfg = {
    accounts: [{ adAccountId: C, pageId: "p1" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
    creativeLevel: "AD", creatives: ["a"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 1,
    texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
    targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C", adset: "", ad: "" }, activateOnPublish: false,
  } satisfies BulkConfig;
  const existing = { id: "120000000001", name: "Black Friday", budgetMode: "ABO" as const };
  const limits = { adsetSpendMin: 40, adsetSpendMax: 30 };
  const passed = { ok: false, errors: ["passou do schema"] };
  const preview = (o: object) => previewJob({ ...cfg, ...o } as BulkConfig);

  it("existing campaign with an empty name passes (expand uses its name); without it the name is still required", async () => {
    expect(await preview({ existingCampaign: existing, naming: { ...cfg.naming, campaign: "" } })).toEqual(passed);
    expect(await preview({ naming: { ...cfg.naming, campaign: "" } })).not.toEqual(passed);
  });
  it("limits with minimum ≥ maximum: outside CBO they are dropped before the schema; on CBO they are still rejected", async () => {
    const msg = { ok: false, errors: ["O mínimo precisa ser menor que o máximo."] };
    expect(await preview({ budget: { ...cfg.budget, mode: "ABO", ...limits } })).toEqual(passed);
    expect(await preview({ budget: { ...cfg.budget, ...limits }, existingCampaign: existing })).toEqual(passed); // the existing campaign (ABO) wins
    expect(await preview({ budget: { ...cfg.budget, ...limits } })).toEqual(msg);
    expect(await preview({ budget: { ...cfg.budget, mode: "ABO", ...limits }, existingCampaign: { ...existing, budgetMode: "CBO" } })).toEqual(msg);
  });
  it("publishJob rereads the draft from the database and also gets past the schema", async () => {
    db.tables.bulk_jobs = [{ id: JOB, status: "draft", config: { ...cfg, existingCampaign: existing, naming: { ...cfg.naming, campaign: "" }, budget: { ...cfg.budget, mode: "ABO", ...limits } } }];
    // the check after the schema is the account, which is not in the fake database
    expect(await publishJob(JOB, { activateOnPublish: false })).toEqual({ ok: false, error: `${C}: Conta não encontrada.` });
  });
});
