import { beforeEach, describe, expect, it, vi } from "vitest";
import { expand } from "@/lib/bulk/expand";
import { bulkConfigSchema, type BulkConfig } from "@/lib/bulk/schema";
import { stepIssues } from "@/lib/bulk/wizard";
import {
  distributePoolPages,
  filterActivePoolPages,
  filterNonBlacklistedPages,
  findBlacklistedDraftPages,
  pagePoolInputSchema,
  pickPoolPage,
  sortPoolPages,
  validatePagesNotBlacklisted,
} from "@/lib/page-pools";

const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const U3 = "00000000-0000-4000-8000-000000000003";

const st = vi.hoisted(() => ({
  me: { userId: "00000000-0000-4000-8000-000000000001", role: "visualizador", allowedAccountIds: new Set<string>() },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => st.me }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      update: () => ({ in: () => ({ select: async () => ({ data: [{ id: U1 }], error: null }) }) }),
      delete: () => ({ eq: () => ({ select: async () => ({ data: [{ id: U2 }], error: null }) }) }),
    }),
  }),
}));

describe("page-pools: validation, blacklist and deterministic rotation", () => {
  it("validates pool create/edit via Zod and prevents duplicates", () => {
    expect(pagePoolInputSchema.safeParse({ name: "  Pool Principal ", description: "   ", pageIds: [U1, U2] })).toEqual({
      success: true,
      data: { name: "Pool Principal", description: null, pageIds: [U1, U2] },
    });
    expect(pagePoolInputSchema.safeParse({ name: "   ", pageIds: [] }).success).toBe(false);
    expect(pagePoolInputSchema.safeParse({ name: "Dup", pageIds: [U1, U1] }).success).toBe(false);
  });

  it("filters blacklisted pages and blocks adding them to a pool", () => {
    const pages = [
      { id: U1, fbPageId: "101", name: "Ativa 1", blacklisted: false, canAdvertise: true, connectionId: "c1" },
      { id: U2, fbPageId: "102", name: "Bloqueada", blacklisted: true, canAdvertise: true, connectionId: "c1" },
      { id: U3, fbPageId: "103", name: "Outra conexão", blacklisted: false, canAdvertise: true, connectionId: "c2" },
    ];
    expect(filterNonBlacklistedPages(pages).map((p) => p.fbPageId)).toEqual(["101", "103"]);
    expect(filterActivePoolPages(pages, { connectionId: "c1", requireCanAdvertise: true }).map((p) => p.fbPageId)).toEqual([
      "101",
    ]);
    expect(validatePagesNotBlacklisted([U1, U2], new Set([U2]))).toEqual({ ok: false, blockedIds: [U2] });
    expect(validatePagesNotBlacklisted([U1, U3], new Set([U2]))).toEqual({ ok: true });
  });

  it("detects blacklisted pages present in drafts", () => {
    const hits = findBlacklistedDraftPages(
      [
        { adAccountId: "a1", pageId: "102" },
        { adAccountId: "a2", pageId: "101" },
      ],
      [{ fbPageId: "102", name: "Pagina Blacklist", connectionId: "c1" }],
      { a1: "c1", a2: "c1" },
    );
    expect(hits).toEqual([{ adAccountId: "a1", fbPageId: "102", name: "Pagina Blacklist" }]);
  });

  it("distributes active pages deterministically per ad and per ad set, skipping the blacklist", () => {
    const pool = sortPoolPages([
      { fbPageId: "p2", name: "B", position: 1, blacklisted: false, canAdvertise: true },
      { fbPageId: "p_bl", name: "BL", position: 0, blacklisted: true, canAdvertise: true },
      { fbPageId: "p1", name: "A", position: 0, blacklisted: false, canAdvertise: true },
      { fbPageId: "p3", name: "C", position: 2, blacklisted: false, canAdvertise: true },
    ]);

    expect(distributePoolPages(pool, 5, { mode: "ad" }).map((p) => p.fbPageId)).toEqual([
      "p1",
      "p2",
      "p3",
      "p1",
      "p2",
    ]);
    expect(distributePoolPages(pool, 6, { mode: "adset", adsPerAdset: 2 }).map((p) => p.fbPageId)).toEqual([
      "p1",
      "p1",
      "p2",
      "p2",
      "p3",
      "p3",
    ]);
    expect(pickPoolPage([{ fbPageId: "p_bl", name: "BL", blacklisted: true }], { adsetIndex: 0, adIndex: 0 })).toBeNull();
  });
});

describe("bulk schema, wizard and expand with Pools and Blacklist", () => {
  const base: BulkConfig = {
    accounts: [{ adAccountId: "act_1", pageId: "", pagePoolId: "pool-1", pageDistribution: "ad", pixelId: "px1" }],
    objective: "OUTCOME_TRAFFIC",
    budget: { mode: "CBO", amount: 50, type: "daily" },
    bidStrategy: "LOWEST_COST_WITHOUT_CAP",
    creativeLevel: "AD",
    creatives: ["m1", "m2"],
    campaignCount: 1,
    campaignsPerCreative: 1,
    adSetsPerCampaign: 2,
    adsPerCreative: 1,
    texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
    targeting: { geo_locations: { countries: ["BR"] } },
    naming: { campaign: "C", adset: "S{conjunto_n}", ad: "{pagina}-{anuncio_n}" },
    urlTags: "pg={{pagina}}",
    activateOnPublish: false,
  };
  const ctx = {
    accountNames: { act_1: "Conta 1" },
    accountCurrencies: { act_1: "BRL" },
    accountTimezones: { act_1: "America/Sao_Paulo" },
    accountConnections: { act_1: "conn-1" },
    creativeNames: { m1: "M1", m2: "M2" },
    now: new Date("2026-11-22T12:00:00Z"),
    pagePools: {
      "pool-1": [
        { fbPageId: "fb1", name: "Pag Um", connectionId: "conn-1", blacklisted: false, canAdvertise: true, position: 0 },
        { fbPageId: "fb2", name: "Pag Dois", connectionId: "conn-1", blacklisted: true, canAdvertise: true, position: 1 },
        { fbPageId: "fb3", name: "Pag Tres", connectionId: "conn-1", blacklisted: false, canAdvertise: true, position: 2 },
        { fbPageId: "fb4", name: "Outra Conn", connectionId: "conn-2", blacklisted: false, canAdvertise: true, position: 3 },
      ],
    },
    pagePoolNames: { "pool-1": "Pool Principal" },
  };

  it("schema accepts a single page OR a pool, and rejects both, neither, or a pool with leadForm", () => {
    expect(bulkConfigSchema.safeParse(base).success).toBe(true);
    expect(bulkConfigSchema.safeParse({ ...base, accounts: [{ adAccountId: "act_1", pageId: "fb1" }] }).success).toBe(true);
    expect(bulkConfigSchema.safeParse({ ...base, accounts: [{ adAccountId: "act_1", pageId: "" }] }).success).toBe(false);
    expect(
      bulkConfigSchema.safeParse({ ...base, accounts: [{ adAccountId: "act_1", pageId: "fb1", pagePoolId: "pool-1" }] })
        .success,
    ).toBe(false);
    expect(
      bulkConfigSchema.safeParse({
        ...base,
        objective: "OUTCOME_LEADS",
        leadForm: true,
        texts: { ...base.texts, cta: "LEARN_MORE" },
        accounts: [{ adAccountId: "act_1", pagePoolId: "pool-1", leadFormId: "12345" }],
      }).success,
    ).toBe(false);
    expect(stepIssues(3, base)).toEqual([]);
  });

  it("expand distributes the pool's active pages per ad and resolves {pagina}/{{pagina}}", () => {
    const r = expand(base, ctx);
    const ads = r.items.filter((i) => i.level === "ad");
    expect(ads.map((a) => a.payload.pageId)).toEqual(["fb1", "fb3", "fb1", "fb3"]);
    expect(ads.map((a) => a.name)).toEqual(["Pag Um-1", "Pag Tres-2", "Pag Um-1", "Pag Tres-2"]);
    expect(ads.map((a) => a.payload.urlTags)).toEqual([
      "pg=Pag%20Um",
      "pg=Pag%20Tres",
      "pg=Pag%20Um",
      "pg=Pag%20Tres",
    ]);
  });

  it("expand distributes the pool's pages per ad set when pageDistribution = adset", () => {
    const r = expand(
      {
        ...base,
        accounts: [{ adAccountId: "act_1", pageId: "", pagePoolId: "pool-1", pageDistribution: "adset" }],
      },
      ctx,
    );
    const ads = r.items.filter((i) => i.level === "ad");
    expect(ads.map((a) => a.payload.pageId)).toEqual(["fb1", "fb1", "fb3", "fb3"]);
  });

  it("expand rejects a pool with no active pages or a blacklisted single page", () => {
    expect(() =>
      expand(base, { ...ctx, pagePools: { "pool-1": [{ fbPageId: "fb2", name: "BL", blacklisted: true, connectionId: "conn-1" }] } }),
    ).toThrow(/sem páginas ativas|não possui páginas ativas/i);

    expect(() =>
      expand(
        { ...base, accounts: [{ adAccountId: "act_1", pageId: "fb2" }] },
        { ...ctx, blacklistedPages: [{ fbPageId: "fb2", name: "BL", connectionId: "conn-1" }] },
      ),
    ).toThrow(/blacklist/i);
  });
});

describe("pages actions: role authorization for Blacklist and Pools", () => {
  beforeEach(() => {
    st.me = { userId: U1, role: "visualizador", allowedAccountIds: new Set() };
  });

  it("blocks viewer from blacklist and pool CRUD and allows manager/owner", async () => {
    const actions = await import("@/app/(app)/paginas/actions");
    expect(await actions.setPagesBlacklistAction([U1], true)).toEqual({
      ok: false,
      error: "Sem permissão para alterar páginas ou pools.",
    });
    expect(await actions.createPagePoolAction({ name: "P", pageIds: [] })).toEqual({
      ok: false,
      error: "Sem permissão para alterar páginas ou pools.",
    });
    expect(await actions.updatePagePoolAction(U2, { name: "P", pageIds: [] })).toEqual({
      ok: false,
      error: "Sem permissão para alterar páginas ou pools.",
    });
    expect(await actions.deletePagePoolAction(U2)).toEqual({
      ok: false,
      error: "Sem permissão para alterar páginas ou pools.",
    });

    st.me.role = "gestor";
    expect(await actions.setPagesBlacklistAction([U1], true)).toEqual({ ok: true, updated: 1 });
    expect(await actions.deletePagePoolAction(U2)).toEqual({ ok: true });
  });
});
