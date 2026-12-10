import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";
import { pickPoolProxy, prepareConnectionProxyPatch, resolveConnectionProxy, type ProxyDbLike } from "@/lib/proxy/resolve";

type FakeState = {
  settings?: { block_ip_leak: boolean; require_remote_dns: boolean } | null;
  proxies: Array<{
    id: string;
    name: string;
    protocol: "http" | "https" | "socks4" | "socks5";
    host: string;
    port: number;
    username_enc: string | null;
    password_enc: string | null;
    country: string | null;
    active: boolean;
  }>;
  schemaError?: { code: string; message: string };
};

function fakeDb(state: FakeState): ProxyDbLike {
  return {
    from(table: string) {
      let eqCol = "";
      let eqVal: unknown;
      const run = () => {
        if (state.schemaError) return { data: null, error: state.schemaError };
        if (table === "proxy_settings") {
          return { data: state.settings ?? null, error: null };
        }
        if (table === "proxies") {
          const rows = state.proxies.filter((p) => (!eqCol ? true : (p as Record<string, unknown>)[eqCol] === eqVal));
          return { data: rows, error: null };
        }
        return { data: [], error: null };
      };
      const chain = {
        eq(col: string, val: unknown) {
          eqCol = col;
          eqVal = val;
          return chain;
        },
        maybeSingle: async () => {
          const r = run();
          if (r.error) return { data: null, error: r.error };
          const d = Array.isArray(r.data) ? r.data[0] ?? null : r.data;
          return { data: d, error: null };
        },
        order: async () => {
          const r = run();
          if (r.error) return { data: null, error: r.error };
          return { data: Array.isArray(r.data) ? r.data : [], error: null };
        },
      };
      return { select: () => chain };
    },
  };
}

describe("resolveConnectionProxy and prepareConnectionProxyPatch", () => {
  it("blocks a 'none' connection when the global anti-leak block is on", async () => {
    const db = fakeDb({ settings: { block_ip_leak: true, require_remote_dns: true }, proxies: [] });
    expect(await resolveConnectionProxy(db, { id: "c1", proxy_mode: "none" })).toEqual({
      blocked: expect.stringMatching(/vazamento de IP/i),
    });
    const prep = await prepareConnectionProxyPatch(db, { mode: "none", blockIpLeak: true });
    expect(prep).toMatchObject({ ok: false });
  });

  it("allows a 'none' connection when the global block is off", async () => {
    const db = fakeDb({ settings: { block_ip_leak: false, require_remote_dns: true }, proxies: [] });
    expect(await resolveConnectionProxy(db, { id: "c1", proxy_mode: "none" })).toBeNull();
  });

  it("blocks an inactive or removed pool proxy or an empty pool without ever falling back to a direct connection", async () => {
    const db = fakeDb({
      settings: { block_ip_leak: false, require_remote_dns: true },
      proxies: [
        { id: "p-off", name: "Off", protocol: "socks5", host: "198.51.100.1", port: 1080, username_enc: null, password_enc: null, country: "US", active: false },
      ],
    });
    expect(await resolveConnectionProxy(db, { id: "c1", proxy_mode: "pool", proxy_id: "p-off" })).toMatchObject({
      blocked: expect.stringMatching(/inativo ou foi removido/i),
    });
    expect(await resolveConnectionProxy(db, { id: "c1", proxy_mode: "pool", proxy_id: null })).toMatchObject({
      blocked: expect.stringMatching(/Nenhum servidor proxy ativo/i),
    });
  });

  it("resolves an active pool proxy and distributes deterministically among active proxies", async () => {
    const p1 = { id: "00000000-0000-0000-0000-000000000001", name: "US1", protocol: "socks5" as const, host: "198.51.100.1", port: 1080, username_enc: encrypt("u1"), password_enc: encrypt("s1"), country: "US", active: true };
    const p2 = { id: "00000000-0000-0000-0000-000000000002", name: "GB1", protocol: "https" as const, host: "198.51.100.2", port: 8443, username_enc: null, password_enc: null, country: "GB", active: true };
    const db = fakeDb({ settings: { block_ip_leak: true, require_remote_dns: true }, proxies: [p1, p2] });

    const chosen = pickPoolProxy("conn-123", [p2, p1]);
    expect(chosen).toEqual(pickPoolProxy("conn-123", [p1, p2]));

    const resolved = await resolveConnectionProxy(db, { id: "c1", proxy_mode: "pool", proxy_id: p1.id });
    expect(resolved).toEqual({
      target: { id: p1.id, name: "US1", protocol: "socks5", host: "198.51.100.1", port: 1080, username: "u1", password: "s1", country: "US" },
      requireRemoteDns: true,
    });
  });

  it("encrypts a custom proxy and keeps the existing password with keepPassword=true", async () => {
    const db = fakeDb({ settings: { block_ip_leak: false, require_remote_dns: true }, proxies: [] });
    const p1 = await prepareConnectionProxyPatch(db, {
      mode: "custom",
      blockIpLeak: true,
      custom: { protocol: "socks5", host: "198.51.100.9", port: 1080, username: "alice", password: "segredo_super_forte", country: "us" },
    });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(decrypt(p1.patch.custom_proxy_password_enc!)).toBe("segredo_super_forte");
    expect(p1.patch.custom_proxy_country).toBe("US");

    const p2 = await prepareConnectionProxyPatch(
      db,
      {
        mode: "custom",
        blockIpLeak: true,
        custom: { protocol: "socks5", host: "198.51.100.9", port: 1080, username: "alice", password: null, keepPassword: true, country: "US" },
      },
      { custom_proxy_username_enc: p1.patch.custom_proxy_username_enc, custom_proxy_password_enc: p1.patch.custom_proxy_password_enc },
    );
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    expect(decrypt(p2.patch.custom_proxy_password_enc!)).toBe("segredo_super_forte");
  });

  it("falls back gracefully if the 0023 tables/columns do not exist in the database yet", async () => {
    const db = fakeDb({ proxies: [], schemaError: { code: "42P01", message: "relation proxies does not exist" } });
    expect(await resolveConnectionProxy(db, { id: "c1", proxy_mode: "none" })).toBeNull();
  });
});
