import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import type { BulkConfig } from "@/lib/bulk/schema";

const C = "00000000-0000-4000-8000-00000000000c", JOB = "00000000-0000-4000-8000-0000000000f1";
const cfg = {
  accounts: [{ adAccountId: C, pageId: "111" }], objective: "OUTCOME_TRAFFIC", budget: { mode: "CBO", amount: 50, type: "daily" }, bidStrategy: "LOWEST_COST_WITHOUT_CAP",
  creativeLevel: "AD", creatives: ["a", "b"], campaignCount: 1, campaignsPerCreative: 1, adSetsPerCampaign: 1, adsPerCreative: 5,
  texts: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://x.com", cta: "SHOP_NOW" },
  targeting: { geo_locations: { countries: ["BR"] } }, naming: { campaign: "C", adset: "", ad: "" }, activateOnPublish: false,
} satisfies BulkConfig;

const s = vi.hoisted(() => ({
  volume: (async () => []) as () => Promise<unknown[]>,
  queued: 0,
  queueFilters: [] as unknown[][],
  locks: 0,
  inserted: 0,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/bulk/ctx", () => ({
  loadCtx: async () => ({
    accountNames: { [C]: "Conta C" }, accountCurrencies: { [C]: "BRL" }, accountTimezones: { [C]: "America/Sao_Paulo" },
    creativeNames: { a: "A", b: "B" }, now: new Date("2026-01-01T12:00:00Z"), pageNames: { "111": "Loja X" },
  }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async () => ({ token: "t", appSecret: undefined, fb: "act_1", currency: "BRL", proxy: null }),
  withAccountTokenFallback: (t: { token: string }, fn: (c: unknown) => unknown) => fn({ token: t.token, appSecret: undefined, proxy: null }),
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graphPaged: async (_t: string, path: string, params: Record<string, unknown>) => {
    expect(path).toBe("act_1/ads_volume");
    expect(params.show_breakdown_by_actor).toBe(true);
    return s.volume();
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const rows: Record<string, Record<string, unknown>[]> = {
        bulk_jobs: [{ id: JOB, status: "draft", config: cfg }],
        ad_accounts: [{ id: C, name: "Conta C", connection_id: "cn", status: "ativa", archived: false }],
      };
      let updating = false;
      const b = {
        select: () => b, in: () => b, eq: () => b, is: () => b,
        update: (v: { status?: string }) => { updating = true; if (v.status === "publishing") s.locks++; return b; },
        maybeSingle: async () => ({ data: (rows[table] ?? [])[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => ok({ data: updating ? [{ id: JOB }] : (rows[table] ?? []), error: null }),
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => {
      const filters: unknown[] = [];
      const b = {
        select: (...a: unknown[]) => { filters.push(["select", ...a]); return b; },
        eq: (...a: unknown[]) => { filters.push(["eq", ...a]); return b; },
        in: (...a: unknown[]) => { filters.push(["in", ...a]); return b; },
        neq: (...a: unknown[]) => { filters.push(["neq", ...a]); return b; },
        is: (...a: unknown[]) => { filters.push(["is", ...a]); return b; },
        insert: async (r: unknown[]) => { s.inserted += r.length; return { error: null }; },
        then: (ok: (r: unknown) => void) => { s.queueFilters.push(filters); return ok({ count: s.queued, error: null }); },
      };
      return b;
    },
  }),
}));

const { publishJob } = await import("@/app/(app)/criar-campanha/actions");

const activating = { activateOnPublish: true, confirmActivate: true };
const vol = (running: number, limit: number) => async () => [{ actor_id: "111", ads_running_or_in_review_count: running, limit_on_ads_running_or_in_review: limit }];
beforeEach(() => { s.queued = 0; s.queueFilters.length = 0; s.locks = 0; s.inserted = 0; });

// the plan creates 10 ads (2 creatives x 5) on page 111
describe("publishJob: ads-per-page limit before enqueueing", () => {
  it("above the limit: rejects without locking the draft or saving items", async () => {
    s.volume = vol(240, 250);
    s.queued = 1;
    expect(await publishJob(JOB, activating)).toEqual({
      ok: false, error: "Página Loja X: 240 em veiculação/análise + 1 na fila + 10 novos excede o limite de 250.",
    });
    expect(s.locks).toBe(0);
    expect(s.inserted).toBe(0);
  });
  it("creating paused (they do not count toward the Meta limit): publishes even above the limit, with a notice", async () => {
    s.volume = vol(245, 250);
    expect(await publishJob(JOB, { activateOnPublish: false })).toEqual({
      ok: true, notices: ["Página Loja X: 245 em veiculação/análise + 0 na fila + 10 novos = 255 de 250. Os anúncios serão criados pausados e só contam no limite ao ativar."],
    });
    expect(s.inserted).toBe(12);
  });
  it("the queue counts only active ads not yet created for this page, from jobs neither canceled nor in the trash", async () => {
    s.volume = vol(0, 250);
    await publishJob(JOB, activating);
    expect(s.queueFilters).toEqual([[
      ["select", "id,bulk_jobs!inner(id)", { count: "exact", head: true }],
      ["eq", "level", "ad"], ["in", "status", ["pending", "running"]], ["eq", "payload->>pageId", "111"],
      ["eq", "payload->>status", "ACTIVE"], ["is", "fb_id", null],
      ["neq", "bulk_jobs.status", "canceled"], ["is", "bulk_jobs.deleted_at", null],
    ]]);
  });
  it("near the limit: publishes and returns the notice", async () => {
    s.volume = vol(190, 250);
    expect(await publishJob(JOB, activating)).toEqual({
      ok: true, notices: ["Página Loja X: 190 em veiculação/análise + 0 na fila + 10 novos = 200 de 250 (80% do limite)."],
    });
    expect(s.locks).toBe(1);
    expect(s.inserted).toBe(12); // campaign + ad set + 10 ads
  });
  it("far from the limit: publishes without a notice", async () => {
    s.volume = vol(10, 250);
    expect(await publishJob(JOB, activating)).toEqual({ ok: true });
  });
  it("Meta failed to return the volume: publishes anyway, noting it did not check", async () => {
    s.volume = async () => { throw new MetaError("x", 10, "permission", "x", undefined, undefined, "Permission denied"); };
    const r = await publishJob(JOB, activating);
    expect(r).toEqual({ ok: true, notices: [expect.stringMatching(/^Conta Conta C: não foi possível verificar o limite de anúncios/)] });
    expect(s.inserted).toBe(12);
  });
});
