import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const A1 = "28100000-0000-4000-8000-000000000001";
const A2 = "28100000-0000-4000-8000-000000000002";

// Fake Meta and database: ads_volume answers per account; pages keeps the updates made by the admin client
const st = vi.hoisted(() => ({
  role: "dono",
  accounts: [] as { id: string; name: string; nickname: string | null }[],
  volume: {} as Record<string, unknown[] | Error>,
  calls: [] as { path: string; params: Record<string, unknown>; token: string; opts: Record<string, unknown> }[],
  appFailure: {} as Record<string, Error>,
  usedApps: [] as string[], failedApps: [] as string[],
  pages: [] as { fb_page_id: string }[],
  updates: [] as { patch: Record<string, unknown>; fb: string }[],
  updateFailure: new Set<string>(),
  logs: [] as unknown[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: st.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async (x: unknown) => { st.logs.push(x); } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ not: () => ({ order: async () => ({ data: st.accounts, error: null }) }) }) }) }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => ({
      update: (patch: Record<string, unknown>) => ({
        eq: async (_c: string, fb: string) => {
          if (st.updateFailure.has(fb)) return { error: { message: "x" }, count: null };
          st.updates.push({ patch, fb });
          return { error: null, count: st.pages.filter((p) => p.fb_page_id === fb).length };
        },
      }),
    }),
  }),
}));
// real rotation (withAccountTokenFallback/withAppFallback): only the account token and the apps' usage markers are fake
const PROXY = vi.hoisted(() => ({ target: { protocol: "socks5", host: "proxy.exemplo", port: 1080 }, requireRemoteDns: true }));
const app = (n: number) => ({ id: `app${n}`, connectionId: "C1", label: `App ${n}`, appId: `${n}`, token: `TOKEN${n}`, appSecret: `S${n}`, isDefault: n === 1, lastUsedAt: null });
vi.mock("@/lib/meta/account-token", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/account-token")>()),
  accountToken: async (id: string) => ({ token: "TOKEN1", appSecret: "S1", fb: `act_9${id.slice(-1)}`, currency: "BRL", proxy: PROXY, candidates: [app(1), app(2)] }),
}));
vi.mock("@/lib/meta/connection-apps", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/connection-apps")>()),
  markAppUsed: async (_db: unknown, id: string) => { st.usedApps.push(id); },
  markAppFailure: async (_db: unknown, id: string) => { st.failedApps.push(id); },
}));
vi.mock("@/lib/meta/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/meta/client")>()),
  graphPaged: async (token: string, path: string, params: Record<string, unknown>, opts: Record<string, unknown>) => {
    st.calls.push({ path, params, token, opts });
    if (st.appFailure[`${path}|${token}`]) throw st.appFailure[`${path}|${token}`];
    const r = st.volume[path];
    if (r instanceof Error) throw r;
    return r ?? [];
  },
}));

const { syncSlots } = await import("@/app/(app)/paginas/actions");

describe("Sync Slots", () => {
  beforeEach(() => {
    st.role = "dono"; st.calls = []; st.updates = []; st.logs = []; st.updateFailure = new Set();
    st.appFailure = {}; st.usedApps = []; st.failedApps = [];
    st.accounts = [{ id: A1, name: "Conta 1", nickname: null }, { id: A2, name: "Conta 2", nickname: "Apelido 2" }];
    st.pages = [{ fb_page_id: "111" }, { fb_page_id: "222" }, { fb_page_id: "111" }];
    st.volume = {
      "act_91/ads_volume": [{ actor_id: "111", ads_running_or_in_review_count: 10, limit_on_ads_running_or_in_review: 250 }],
      "act_92/ads_volume": [
        { actor_id: "111", ads_running_or_in_review_count: 12, limit_on_ads_running_or_in_review: 250 },
        { actor_id: "999", ads_running_or_in_review_count: 5, limit_on_ads_running_or_in_review: 50 },
      ],
    };
  });

  it("only the owner syncs; the other roles neither call Meta nor write", async () => {
    for (const role of ["gestor", "visualizador"]) {
      st.role = role;
      expect(await syncSlots()).toEqual({ ok: false, error: "Sem permissão" });
    }
    expect(st.calls).toEqual([]);
    expect(st.updates).toEqual([]);
  });

  it("requests the per-page breakdown with the limit on each account and writes only pages AdsForge knows", async () => {
    expect(await syncSlots()).toEqual({ ok: true, pages: 1, warnings: [] });
    expect(st.calls.map((c) => c.path)).toEqual(["act_91/ads_volume", "act_92/ads_volume"]);
    for (const c of st.calls) {
      expect(c.params).toMatchObject({ show_breakdown_by_actor: true, limit: 100 });
      expect(String(c.params.fields).split(",")).toEqual(expect.arrayContaining(["actor_id", "ads_running_or_in_review_count", "limit_on_ads_running_or_in_review"]));
    }
    // 111 with the pair from the limiting account; 999 is not in pages (update without a row, doesn't count); 222 didn't come from Meta and stays as it was
    expect(st.updates).toEqual([
      { fb: "111", patch: { ads_running: 12, ads_limit: 250, ads_volume_synced_at: expect.any(String) } },
      { fb: "999", patch: { ads_running: 5, ads_limit: 50, ads_volume_synced_at: expect.any(String) } },
    ]);
    expect(st.logs).toEqual([expect.objectContaining({ action: "paginas.sincronizar_slots", result: "ok", detail: expect.objectContaining({ paginas: 1, falhas: 0 }) })]);
  });

  // AGENTS.md: Meta calls always go through the connection's proxy (no direct connection) and, on auth/rate_limit, move to the next app
  it("uses the proxy and the current app's secret; with the 1st app expired, reads the account with the 2nd", async () => {
    st.appFailure["act_91/ads_volume|TOKEN1"] = new MetaError("x", 190, "auth", "Token expirado ou inválido.");
    expect(await syncSlots()).toMatchObject({ ok: true, warnings: [] });
    expect(st.calls.map((c) => [c.path, c.token, c.opts.appSecret])).toEqual([
      ["act_91/ads_volume", "TOKEN1", "S1"],
      ["act_91/ads_volume", "TOKEN2", "S2"],
      ["act_92/ads_volume", "TOKEN1", "S1"],
    ]);
    for (const c of st.calls) expect(c.opts.proxy).toBe(PROXY);
    expect(st.failedApps).toEqual(["app1"]);
    expect(st.usedApps).toEqual(["app2", "app1"]);
  });

  it("an account with a Meta error becomes a warning and doesn't block the others", async () => {
    st.volume["act_91/ads_volume"] = new MetaError("x", 190, "auth", "Token expirado ou inválido.");
    const r = await syncSlots();
    expect(r).toMatchObject({ ok: true, pages: 1, warnings: [expect.stringMatching(/^Conta 1: /)] });
    expect(st.updates.map((u) => u.patch.ads_running)).toEqual([12, 5]);
  });

  it("all accounts failing returns an error and writes nothing", async () => {
    const error = new MetaError("x", 4, "rate_limit", "pausa");
    st.volume = { "act_91/ads_volume": error, "act_92/ads_volume": error };
    expect(await syncSlots()).toMatchObject({ ok: false, error: expect.stringMatching(/^Conta 1: /) });
    expect(st.updates).toEqual([]);
    expect(st.logs).toEqual([expect.objectContaining({ result: "erro", detail: expect.objectContaining({ contas_com_erro: 2 }) })]);
  });

  it("a partially failing write warns how many pages weren't saved, without a plain success toast", async () => {
    st.pages.push({ fb_page_id: "999" });
    st.updateFailure.add("999");
    const r = await syncSlots();
    expect(r).toEqual({ ok: true, pages: 1, warnings: ["1 página não foi salva; sincronize de novo."] });
    expect(st.logs).toEqual([expect.objectContaining({ result: "erro", detail: expect.objectContaining({ falhas: 1 }) })]);
  });
});
