import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fake PostgREST with only what getAccount and the app markers read/write; counts reads per table.
// worker_conta mimics the 0029 version: connection, apps (without last_used_at/last_error) and proxy settings
const fakeDb = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  reads: {} as Record<string, number>,
  rpc: [] as { fn: string; args: unknown }[],
  beforeReadingApps: null as null | (() => Promise<void>),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (fn: string, args: Record<string, unknown>) => {
      fakeDb.rpc.push({ fn, args });
      if (fn !== "worker_conta") return Promise.resolve({ data: [{ job_id: "J1" }, { job_id: "J2" }], error: null });
      const t = fakeDb.tables;
      const a = t.ad_accounts.find((r) => r.id === args.p_account)!;
      const apps = t.connection_apps.filter((x) => x.connection_id === a.connection_id).map((x) => ({ ...x, last_used_at: undefined, last_error: undefined }));
      const version = JSON.stringify([t.connections.find((c) => c.id === a.connection_id), apps, t.proxy_settings]);
      return { single: async () => ({ data: { fb_account_id: a.fb_account_id, connection_id: a.connection_id, versao: version }, error: null }) };
    },
    from: (table: string) => {
      const filters: [string, unknown][] = [];
      let patch: Record<string, unknown> | null = null;
      const rows = () => (fakeDb.tables[table] ?? []).filter((r) => filters.every(([c, v]) => r[c] === v));
      const read = async () => {
        fakeDb.reads[table] = (fakeDb.reads[table] ?? 0) + 1;
        if (table === "connection_apps") await fakeDb.beforeReadingApps?.();
        return rows().map((r) => ({ ...r }));
      };
      const b = {
        select: () => b,
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        eq: (c: string, v: unknown) => { filters.push([c, v]); return b; },
        order: async () => ({ data: await read(), error: null }),
        single: async () => ({ data: (await read())[0], error: null }),
        maybeSingle: async () => ({ data: (await read())[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => {
          rows().forEach((r) => Object.assign(r, patch));
          return ok({ data: null, error: null });
        },
      };
      return b;
    },
  }),
}));

const T0 = Date.parse("2026-12-01T12:00:00Z");
async function load() {
  vi.resetModules();
  const m = await import("../worker/db");
  return { db: m.supabaseWorkerDb(), TTL: m.CONNECTION_TTL_MS };
}
const app = (id: string, last_used_at: string | null) => ({
  id, connection_id: "C1", label: id, app_id: null, app_secret_enc: null, token_enc: `enc-${id}`,
  is_default: id === "A1", active: true, status: "ok", last_error: null, last_used_at, created_at: "2026-01-01T00:00:00Z",
});

describe("worker connection cache", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    fakeDb.tables = {
      ad_accounts: [{ id: "ACC1", fb_account_id: "act_1", connection_id: "C1" }, { id: "ACC2", fb_account_id: "act_2", connection_id: "C1" }],
      connections: [{ id: "C1", name: "Perfil", kind: "profile", token_enc: "enc-conn", app_secret_enc: null, app_id: null, proxy_mode: "none" }],
      proxy_settings: [{ id: 1, block_ip_leak: false, require_remote_dns: true }],
      connection_apps: [app("A1", null), app("A2", "2026-11-30T00:00:00Z")],
    };
    fakeDb.reads = {};
    fakeDb.rpc = [];
    fakeDb.beforeReadingApps = null;
  });
  afterEach(() => vi.useRealTimers());

  it("reads the connection only once (without the 2nd proxy read) and reuses it within the TTL", async () => {
    const { db, TTL } = await load();
    const a = await db.getAccount("ACC1");
    expect(a).toMatchObject({ fb_account_id: "act_1", connection: { id: "C1", kind: "profile", token_enc: "enc-conn", proxy: null } });
    expect(a.connection?.apps?.map((x) => x.id)).toEqual(["A1", "A2"]);
    expect(fakeDb.reads).toEqual({ connections: 1, proxy_settings: 1, connection_apps: 1 });

    vi.setSystemTime(T0 + TTL - 1);
    expect((await db.getAccount("ACC2")).connection?.id).toBe("C1");
    expect(fakeDb.reads).toEqual({ connections: 1, proxy_settings: 1, connection_apps: 1 });

    vi.setSystemTime(T0 + TTL);
    await db.getAccount("ACC1");
    expect(fakeDb.reads).toEqual({ connections: 2, proxy_settings: 2, connection_apps: 2 });
    expect(fakeDb.rpc.map((r) => r.fn)).toEqual(["worker_conta", "worker_conta", "worker_conta"]);
  });

  // changes made on the web don't go through the worker: the connection version changes and the cache is dropped
  it("reconnecting on the web applies to the next item", async () => {
    const { db } = await load();
    await db.getAccount("ACC1");
    fakeDb.tables.connection_apps[0].token_enc = "enc-novo";
    expect((await db.getAccount("ACC1")).connection?.apps?.[0].token_enc).toBe("enc-novo");
  });

  it("global IP leak block turned on on the web applies to the next item", async () => {
    const { db } = await load();
    expect((await db.getAccount("ACC1")).connection?.proxy).toBeNull();
    fakeDb.tables.proxy_settings[0].block_ip_leak = true;
    expect((await db.getAccount("ACC1")).connection?.proxy).toMatchObject({ blocked: expect.stringContaining("vazamento de IP") });
  });

  it("a failed app is not served from the cache: the next read comes from the database", async () => {
    const { db } = await load();
    await db.getAccount("ACC1");
    await db.markConnectionAppError!("A1", "auth", "Token expirado ou inválido.", new Date().toISOString());
    expect(fakeDb.tables.connection_apps[0]).toMatchObject({ status: "expired" });
    const a = await db.getAccount("ACC1");
    expect(fakeDb.reads.connection_apps).toBe(2);
    expect(a.connection?.apps?.find((x) => x.id === "A1")).toMatchObject({ status: "expired" });
  });

  it("a read that started before an app failed does not enter the cache", async () => {
    const { db } = await load();
    fakeDb.beforeReadingApps = async () => {
      fakeDb.beforeReadingApps = null;
      await db.markConnectionAppError!("A1", "rate_limit", "Limite", new Date().toISOString());
    };
    await db.getAccount("ACC1");
    await db.getAccount("ACC1");
    expect(fakeDb.reads.connections).toBe(2);
  });

  it("a connection marked as expired is read again", async () => {
    const { db } = await load();
    await db.getAccount("ACC1");
    await db.markConnectionExpired("C1", "Reconecte a conexão Perfil");
    await db.getAccount("ACC1");
    expect(fakeDb.reads.connections).toBe(2);
  });

  it("using an app updates the cache so the rotation follows the least recently used app", async () => {
    const { db } = await load();
    await db.getAccount("ACC1");
    await db.markConnectionAppUsed!("A1", "2026-12-01T12:00:00.000Z");
    const apps = (await db.getAccount("ACC1")).connection?.apps ?? [];
    expect(fakeDb.reads.connection_apps).toBe(1);
    expect(apps.find((x) => x.id === "A1")?.last_used_at).toBe("2026-12-01T12:00:00.000Z");
  });

  it("failPendingByConnection filters by connection in the database (RPC) instead of listing the accounts", async () => {
    const { db } = await load();
    expect(await db.failPendingByConnection("C1", "Reconecte", "conexao")).toEqual(["J1", "J2"]);
    expect(fakeDb.rpc).toEqual([{ fn: "fail_pending_by_connection", args: { p_connection: "C1", p_error: "Reconecte", p_error_kind: "conexao" } }]);
    expect(fakeDb.reads.ad_accounts).toBeUndefined();
  });
});
