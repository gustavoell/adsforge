import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";
import { graph, graphPaged } from "@/lib/meta/client";
import { addAppConnection } from "@/lib/meta/oauth";
import type { Store } from "@/lib/meta/store";
import { syncConnection } from "@/lib/meta/sync";

const proof = (secret: string, token: string) => createHmac("sha256", secret).update(token).digest("hex");

// fake fetch: records URLs/bodies and responds by path
function fakeFetch(routes: Record<string, unknown> = {}) {
  const seen: URLSearchParams[] = [];
  const paths: string[] = [];
  const methods: string[] = [];
  const urls: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    methods.push(init?.method ?? "GET");
    urls.push(url);
    const u = new URL(url);
    seen.push(init?.body ? new URLSearchParams(String(init.body)) : u.searchParams);
    const path = u.pathname.replace(/^\/v[\d.]+\//, "");
    paths.push(path);
    return new Response(JSON.stringify(routes[path] ?? { data: [] }), { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, seen, paths, methods, urls };
}

describe("connection kind 'app'", () => {
  it("sync uses the connection app secret in appsecret_proof", async () => {
    const f = fakeFetch({ "me/permissions": { data: [{ permission: "ads_read", status: "granted" }, { permission: "x", status: "declined" }] } });
    const db = {
      getConnection: vi.fn().mockResolvedValue({ id: "c1", kind: "app", fb_business_id: null, token_enc: encrypt("tok-app"), app_secret_enc: encrypt("segredo-do-app") }),
      patchConnection: vi.fn().mockResolvedValue(undefined),
      saveBusinesses: vi.fn(), saveAccounts: vi.fn(), markMissing: vi.fn(), savePages: vi.fn(), savePixels: vi.fn(), prune: vi.fn(),
    } as unknown as Store;
    await syncConnection("c1", {
      db,
      graph: ((t, p, o) => graph(t, p, { ...o, fetchImpl: f.fetchImpl, sleep: async () => {} })) as typeof graph,
      graphPaged: ((t, p, params, o) => graphPaged(t, p, params, { ...o, fetchImpl: f.fetchImpl, sleep: async () => {} })) as typeof graphPaged,
    });
    expect(f.seen.length).toBeGreaterThan(2);
    for (const q of f.seen) expect(q.get("appsecret_proof")).toBe(proof("segredo-do-app", "tok-app"));
    expect(f.paths).toContain("me/businesses");
    expect(db.patchConnection).toHaveBeenLastCalledWith("c1", expect.objectContaining({ status: "ok", permissions: ["ads_read"] }));
  });

  it("addAppConnection checks /me with the app proof, exchanges the token and stores everything encrypted", async () => {
    const perms = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list"].map((permission) => ({ permission, status: "granted" }));
    const f = fakeFetch({ me: { id: "u1", name: "Ana" }, "oauth/access_token": { access_token: "longo", expires_in: 5000 }, "me/permissions": { data: perms } });
    const db = {
      findConnection: vi.fn().mockResolvedValue(null),
      insertConnection: vi.fn(async (r: unknown) => ({ id: "n1", ...(r as object) })),
    } as unknown as Store;
    await addAppConnection(
      { appId: "123456", appSecret: "segredo-do-app", token: "curto" },
      { db, graph: ((t, p, o) => graph(t, p, { ...o, fetchImpl: f.fetchImpl })) as typeof graph, createdBy: "d" },
    );
    expect(f.seen[0].get("appsecret_proof")).toBe(proof("segredo-do-app", "curto"));
    expect(f.methods[1]).toBe("POST"); // secret in the body
    expect(f.urls[1]).not.toContain("segredo-do-app");
    expect(f.seen[1].get("grant_type")).toBe("fb_exchange_token");
    expect(f.seen[1].get("client_id")).toBe("123456");
    expect(f.seen[1].get("client_secret")).toBe("segredo-do-app");
    expect(f.seen[1].get("fb_exchange_token")).toBe("curto");
    const row = (db.insertConnection as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(row).toMatchObject({ kind: "app", app_id: "123456", name: "Ana", fb_user_id: "u1" });
    expect(decrypt(row.token_enc)).toBe("longo");
    expect(decrypt(row.app_secret_enc)).toBe("segredo-do-app");
    expect(JSON.stringify(row)).not.toContain("segredo-do-app");
  });

  it("addAppConnection rejects a token without the required permissions", async () => {
    const f = fakeFetch({ me: { id: "u1" }, "oauth/access_token": { access_token: "longo" }, "me/permissions": { data: [{ permission: "ads_read", status: "granted" }] } });
    const db = { findConnection: vi.fn(), insertConnection: vi.fn() } as unknown as Store;
    await expect(addAppConnection({ appId: "123456", appSecret: "segredo-do-app", token: "curto" }, { db, graph: ((t, p, o) => graph(t, p, { ...o, fetchImpl: f.fetchImpl })) as typeof graph }))
      .rejects.toThrow(/Faltam permissões/);
    expect(db.insertConnection).not.toHaveBeenCalled();
  });
});
