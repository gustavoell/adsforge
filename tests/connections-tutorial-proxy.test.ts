import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProxyDbLike } from "@/lib/proxy/resolve";

const st = vi.hoisted(() => ({ calls: [] as { action: string; input: Record<string, unknown> }[] }));
vi.mock("@/app/(app)/conexoes/actions", () => ({
  addSystemUserProfile: async (input: Record<string, unknown>) => { st.calls.push({ action: "system_user", input }); return { ok: true }; },
  addAppProfile: async (input: Record<string, unknown>) => { st.calls.push({ action: "app", input }); return { ok: true }; },
  startProfileConnection: async () => ({ ok: true }),
}));
vi.mock("@/app/(app)/conexoes/proxy-actions", () => ({ testAdHocProxy: async () => ({ ok: false, error: "x" }) }));

const { defaultProxyDraft, proxyDraftError, ProxySelector, toProxySelection } = await import("@/app/(app)/conexoes/proxy");
const { submitConnection, toSavedState } = await import("@/app/(app)/conexoes/connection-tutorial");
const { prepareConnectionProxyPatch } = await import("@/lib/proxy/resolve");

type Draft = ReturnType<typeof defaultProxyDraft>;
const activeProxy = { id: "p1", name: "Proxy EUA", protocol: "socks5" as const, host: "198.51.100.7", port: 1080, country: "US", active: true, last_ip: null, last_latency_ms: null };
const strict = { block_ip_leak: true, require_remote_dns: true };
const loose = { block_ip_leak: false, require_remote_dns: true };
const custom = (patch: Partial<Draft> = {}): Draft => ({
  ...defaultProxyDraft(strict, []),
  host: "198.51.100.9", port: "1080", username: "alice", password: "segredo_super_forte", ...patch,
});

// minimal fake database for prepareConnectionProxyPatch: proxy_settings and proxies
function fakeDb(settings: { block_ip_leak: boolean; require_remote_dns: boolean }, proxies: Record<string, unknown>[]): ProxyDbLike {
  return {
    from(table: string) {
      let filter: [string, unknown] | null = null;
      const rows = () => (table === "proxy_settings" ? [settings] : proxies.filter((p) => !filter || p[filter[0]] === filter[1]));
      const chain = {
        eq(col: string, val: unknown) { filter = [col, val]; return chain; },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        order: async () => ({ data: rows(), error: null }),
      };
      return { select: () => chain };
    },
  };
}

describe("proxy validation before continuing (modal and tutorial)", () => {
  it("strict mode rejects No proxy", () => {
    expect(proxyDraftError({ ...custom(), mode: "none" }, strict, [activeProxy])).toMatch(/anti-vazamento/);
    expect(proxyDraftError({ ...custom(), mode: "none" }, loose, [])).toBeNull();
  });
  it("automatic pool requires at least one active proxy", () => {
    const pool = { ...custom(), mode: "pool" as const, proxyId: "" };
    expect(proxyDraftError(pool, strict, [{ ...activeProxy, active: false }])).toMatch(/Cadastre e ative/);
    expect(proxyDraftError(pool, strict, [activeProxy])).toBeNull();
  });
  it("pool with a chosen proxy requires it to still be active", () => {
    const pool = { ...custom(), mode: "pool" as const, proxyId: "p1" };
    expect(proxyDraftError(pool, strict, [activeProxy])).toBeNull();
    expect(proxyDraftError(pool, strict, [{ ...activeProxy, active: false }])).toMatch(/não está mais ativo/);
    expect(proxyDraftError(pool, strict, [{ ...activeProxy, id: "p2" }])).toMatch(/não está mais ativo/);
  });
  it("custom requires host and port", () => {
    expect(proxyDraftError(custom({ host: " " }), strict, [])).toMatch(/host e porta/);
    expect(proxyDraftError(custom({ port: "" }), strict, [])).toMatch(/host e porta/);
    expect(proxyDraftError(custom(), strict, [])).toBeNull();
  });
});

describe("connection tutorial: proxy", () => {
  beforeEach(() => { st.calls = []; });

  it("sends the chosen proxy to addSystemUserProfile and addAppProfile", async () => {
    const proxy = toProxySelection(custom());
    const cred = { token: "EAAtoken123456", appSecret: "segredo_do_app", nickname: "" };
    const base = { ramo: null, passo: 9, marcadas: [], bm: "Minha BM", perfil: "Meu perfil", appId: "123456" };
    await submitConnection({ ...base, ramo: "system_user" }, cred, proxy);
    await submitConnection({ ...base, ramo: "app" }, cred, proxy);
    expect(st.calls).toEqual([
      { action: "system_user", input: { token: cred.token, name: "Minha BM", proxy } },
      { action: "app", input: { appId: "123456", appSecret: cred.appSecret, token: cred.token, name: "Meu perfil", proxy } },
    ]);
    expect(proxy).toMatchObject({ mode: "custom", custom: { host: "198.51.100.9", port: 1080, username: "alice", password: "segredo_super_forte" } });
  });

  it("the state saved in the browser carries neither the proxy username nor password", () => {
    const s = { ramo: "app" as const, passo: 4, marcadas: ["a:0"], bm: "", perfil: "P", appId: "123456" };
    const json = JSON.stringify(toSavedState({ ...s, proxy: custom(), token: "EAAtoken" } as typeof s));
    expect(JSON.parse(json)).toEqual(s);
    expect(json).not.toMatch(/alice|segredo_super_forte|username|password|EAAtoken/);
  });

  it("with the global block, the tutorial default proxy (registered or custom) passes on the server", async () => {
    const db = fakeDb(strict, [{ ...activeProxy, username_enc: null, password_enc: null }]);
    const fromPool = defaultProxyDraft(strict, [activeProxy]);
    expect(fromPool.mode).toBe("pool");
    expect(proxyDraftError(fromPool, strict, [activeProxy])).toBeNull();
    expect(await prepareConnectionProxyPatch(db, toProxySelection(fromPool))).toMatchObject({ ok: true, patch: { proxy_mode: "pool" } });

    const customDraft = custom();
    expect(customDraft.mode).toBe("custom");
    expect(await prepareConnectionProxyPatch(fakeDb(strict, []), toProxySelection(customDraft))).toMatchObject({ ok: true, patch: { proxy_mode: "custom" } });

    // without the tutorial selection the action would fall back to "none", rejected in strict mode
    expect(await prepareConnectionProxyPatch(db, { mode: "none", blockIpLeak: true })).toMatchObject({ ok: false, error: expect.stringMatching(/anti-vazamento/) });
  });

  it("the proxy selector warns that a proxy does not stop Meta from linking accounts", () => {
    const html = renderToStaticMarkup(createElement(ProxySelector, { label: "Escolha o proxy", value: custom(), onChange: () => {}, proxies: [activeProxy], settings: strict }));
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/não impede a Meta de ligar perfis e contas pela BM, forma de pagamento, pixel ou criativos/);
  });
});
