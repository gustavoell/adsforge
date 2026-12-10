import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildControlledTestPlan, buildStatusPatch, matchesAccountWarmupFilter, normalizeOperationalNote,
} from "@/lib/accounts";
import { filterExportJobs, matchesWarmupFilter, type ExportFilter, type ExportJob } from "@/lib/queue";

const state = vi.hoisted(() => ({
  role: "dono" as "dono" | "gestor" | "visualizador",
  allowed: new Set<string>(),
  accounts: [] as Record<string, unknown>[],
  updates: [] as { table: string; patch: Record<string, unknown>; ids?: unknown[] }[],
  inserts: [] as { table: string; rows: unknown }[],
  setupOk: true,
  failAccountToken: false,
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => state.revalidated.push(p) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/auth/require-member", () => ({
  requireMember: async () => ({ userId: "U1", role: state.role, allowedAccountIds: state.allowed }),
}));
vi.mock("@/lib/meta/account-token", () => ({
  accountToken: async (id: string, me: { role: string; allowedAccountIds: Set<string> }) => {
    if (me.role !== "dono" && !me.allowedAccountIds.has(id)) return "Sem permissão nesta conta.";
    if (state.failAccountToken) return "A conta não tem conexão.";
    return { token: "tok", appSecret: undefined, fb: "act_123", currency: "BRL", proxy: null };
  },
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graph: async (_token: string, path: string) => {
    if (path.endsWith("/adspixels")) return { data: [{ id: "px1" }] };
    return state.setupOk
      ? { account_status: 1, disable_reason: 0, funding_source_details: { display_string: "Visa *1234" }, currency: "BRL", timezone_name: "America/Sao_Paulo" }
      : { account_status: 1, disable_reason: 0, funding_source_details: null, currency: "BRL", timezone_name: "America/Sao_Paulo" };
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: (table: string) => {
      let patch: Record<string, unknown> = {};
      const b = {
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        insert: (rows: unknown) => {
          state.inserts.push({ table, rows });
          return Promise.resolve({ error: null });
        },
        eq: (_col: string, val: unknown) => {
          state.updates.push({ table, patch, ids: [val] });
          return Promise.resolve({ error: null });
        },
        in: (_col: string, ids: unknown[]) => {
          state.updates.push({ table, patch, ids });
          return Promise.resolve({ error: null });
        },
      };
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      let rows = state.accounts;
      let patch: Record<string, unknown> | null = null;
      const b = {
        select: (_c?: string, opts?: { head?: boolean }) => {
          if (table === "pages" && opts?.head) return { eq: () => Promise.resolve({ count: 1, error: null }) };
          return b;
        },
        eq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] === val);
          return b;
        },
        in: (col: string, ids: unknown[]) => {
          rows = rows.filter((r) => ids.includes(r[col]));
          return b;
        },
        insert: (row: unknown) => {
          state.inserts.push({ table, rows: row });
          return Promise.resolve({ error: null });
        },
        update: (p: Record<string, unknown>) => {
          patch = p;
          return b;
        },
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => {
          if (patch) {
            state.updates.push({ table, patch });
            return ok({ data: [], error: null });
          }
          return ok({ data: rows, error: null });
        },
      };
      return b;
    },
  }),
}));

const {
  updateAccountsOperationalStatus,
  verifyAndRecordAccountTests,
  enqueueAccountTestCampaign,
} = await import("@/app/(app)/contas/actions");

const ACC_A = "00000000-0000-4000-8000-00000000000a";
const ACC_B = "00000000-0000-4000-8000-00000000000b";

describe("pure rules: tested/warmed accounts and queue filter", () => {
  it("matchesAccountWarmupFilter filters every combination correctly", () => {
    const neither = { testedAt: null, warmedAt: null };
    const testedOnly = { testedAt: "2026-12-01T10:00:00Z", warmedAt: null };
    const warmedOnly = { testedAt: null, warmedAt: "2026-12-01T10:00:00Z" };
    const both = { testedAt: "2026-12-01T10:00:00Z", warmedAt: "2026-12-02T10:00:00Z" };

    expect([neither, testedOnly, warmedOnly, both].map((c) => matchesAccountWarmupFilter(c, ""))).toEqual([true, true, true, true]);
    expect([neither, testedOnly, warmedOnly, both].map((c) => matchesAccountWarmupFilter(c, "testadas"))).toEqual([false, true, false, true]);
    expect([neither, testedOnly, warmedOnly, both].map((c) => matchesAccountWarmupFilter(c, "nao_testadas"))).toEqual([true, false, true, false]);
    expect([neither, testedOnly, warmedOnly, both].map((c) => matchesAccountWarmupFilter(c, "aquecidas"))).toEqual([false, false, true, true]);
    expect([neither, testedOnly, warmedOnly, both].map((c) => matchesAccountWarmupFilter(c, "nao_aquecidas"))).toEqual([true, true, false, false]);
    expect([neither, testedOnly, warmedOnly, both].map((c) => matchesAccountWarmupFilter(c, "prontas"))).toEqual([false, false, false, true]);
  });

  it("normalizeOperationalNote and buildStatusPatch normalize spaces and unmark correctly", () => {
    expect(normalizeOperationalNote("   ")).toBeNull();
    expect(normalizeOperationalNote("  Cartão OK  ")).toBe("Cartão OK");
    expect(normalizeOperationalNote("a".repeat(300))).toHaveLength(280);

    expect(buildStatusPatch("testada", true, "  Validada ", "2026-12-07T12:00:00Z")).toEqual({
      tested_at: "2026-12-07T12:00:00Z",
      tested_note: "Validada",
    });
    expect(buildStatusPatch("testada", false, "qualquer")).toEqual({
      tested_at: null,
      tested_note: null,
    });
    expect(buildStatusPatch("aquecida", true, "   ", "2026-12-07T12:00:00Z")).toEqual({
      warmed_at: "2026-12-07T12:00:00Z",
      warmed_note: null,
    });
  });

  it("buildControlledTestPlan always creates as PAUSED (never ACTIVE)", () => {
    let seq = 0;
    const plan = buildControlledTestPlan("job-1", [{ id: ACC_A, name: "Conta A" }, { id: ACC_B, name: "Conta B" }], {
      kind: "aquecida",
      objective: "OUTCOME_AWARENESS",
      now: new Date("2026-12-07T12:00:00Z"),
      newId: () => `item-${++seq}`,
    });
    expect(plan.jobName).toContain("[AQUECIMENTO]");
    expect(plan.config).toMatchObject({ warmupTest: true, activateOnPublish: false, objective: "OUTCOME_AWARENESS" });
    expect(plan.items).toHaveLength(2);
    for (const item of plan.items) {
      expect(item.level).toBe("campaign");
      expect(item.payload.status).toBe("PAUSED");
      expect(item.payload.status).not.toBe("ACTIVE");
    }
  });

  it("matchesWarmupFilter hides test jobs by default and shows them when enabled", () => {
    expect(matchesWarmupFilter(false, false)).toBe(true);
    expect(matchesWarmupFilter(undefined, false)).toBe(true);
    expect(matchesWarmupFilter(true, false)).toBe(false);
    expect(matchesWarmupFilter(true, true)).toBe(true);

    const base: ExportJob = {
      id: "1", name: "Normal", status: "done", total: 1, done: 1, failed: 0, createdAt: "2026-12-01T10:00:00Z",
      deleted: false, connectionName: null, accounts: "Conta A", accountIds: [ACC_A], levels: { ad: { done: 1, total: 1 } },
    };
    const testJob: ExportJob = { ...base, id: "2", name: "Teste", isWarmupTest: true };
    const f: ExportFilter = { from: "", to: "", dateField: "criacao", profile: "", account: "", name: "", id: "", status: [], result: "todos", trash: false };
    expect(filterExportJobs([base, testJob], f).map((j) => j.id)).toEqual(["1", "2"]);
    expect(filterExportJobs([base, testJob], { ...f, includeTests: false }).map((j) => j.id)).toEqual(["1"]);
  });
});

describe("account actions: authorization and recording", () => {
  beforeEach(() => {
    state.role = "dono";
    state.allowed = new Set();
    state.updates = [];
    state.inserts = [];
    state.revalidated = [];
    state.setupOk = true;
    state.failAccountToken = false;
    state.accounts = [
      { id: ACC_A, name: "Conta A", nickname: null, connection_id: "conn-1", status: "ativa", archived: false },
      { id: ACC_B, name: "Conta B", nickname: "Apelido B", connection_id: "conn-1", status: "ativa", archived: false },
    ];
  });

  it("updateAccountsOperationalStatus blocks viewer and manager without canAct, but allows an authorized manager", async () => {
    state.role = "visualizador";
    expect((await updateAccountsOperationalStatus({ ids: [ACC_A], kind: "testada", active: true })).ok).toBe(false);

    state.role = "gestor";
    state.allowed = new Set([ACC_A]);
    expect((await updateAccountsOperationalStatus({ ids: [ACC_A, ACC_B], kind: "testada", active: true })).ok).toBe(false);
    expect(state.updates).toHaveLength(0);

    const okRes = await updateAccountsOperationalStatus({ ids: [ACC_A], kind: "aquecida", active: true, note: "  Aquecimento OK  " });
    expect(okRes.ok).toBe(true);
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0].patch).toMatchObject({ warmed_note: "Aquecimento OK" });
    expect(state.updates[0].patch.warmed_at).toEqual(expect.any(String));
    expect(state.revalidated).toContain("/contas");
  });

  it("verifyAndRecordAccountTests marks tested only when setup is ok", async () => {
    state.role = "gestor";
    state.allowed = new Set([ACC_A]);

    const r1 = await verifyAndRecordAccountTests({ ids: [ACC_A], note: "Setup validado" });
    expect(r1).toMatchObject({ ok: true, approved: 1, attention: 0, failures: 0 });
    expect(state.updates[0].patch).toMatchObject({ setup_status: "ok", tested_note: "Setup validado" });
    expect(state.updates[0].patch.tested_at).toEqual(expect.any(String));

    state.updates = [];
    state.setupOk = false;
    const r2 = await verifyAndRecordAccountTests({ ids: [ACC_A] });
    expect(r2).toMatchObject({ ok: true, approved: 0, attention: 1, failures: 0 });
    expect(state.updates[0].patch.setup_status).toBe("atencao");
    expect(state.updates[0].patch.tested_at).toBeUndefined();
  });

  it("enqueueAccountTestCampaign rejects activateOnPublish=true and archived accounts, and saves a PAUSED job with is_warmup_test=true", async () => {
    const active = await enqueueAccountTestCampaign({ ids: [ACC_A], kind: "testada", activateOnPublish: true });
    expect(active.ok).toBe(false);

    state.accounts[0].archived = true;
    const archived = await enqueueAccountTestCampaign({ ids: [ACC_A], kind: "testada" });
    expect(archived.ok).toBe(false);

    state.accounts[0].archived = false;
    state.role = "gestor";
    state.allowed = new Set([ACC_A, ACC_B]);
    const ok = await enqueueAccountTestCampaign({ ids: [ACC_A, ACC_B], kind: "testada", campaignName: "Teste Setup" });
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.jobId).toBeTruthy();

    const jobInsert = state.inserts.find((i) => i.table === "bulk_jobs")?.rows as Record<string, unknown>;
    expect(jobInsert).toMatchObject({ name: "Teste Setup", status: "publishing", is_warmup_test: true });

    const itemsInsert = state.inserts.find((i) => i.table === "bulk_items")?.rows as { payload: { status: string } }[];
    expect(itemsInsert).toHaveLength(2);
    expect(itemsInsert.every((i) => i.payload.status === "PAUSED")).toBe(true);
    expect(state.updates.some((u) => u.table === "bulk_jobs" && u.patch.status === "queued" && u.patch.total === 2)).toBe(true);
  });
});
