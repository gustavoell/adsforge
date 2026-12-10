import { describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { env } from "@/lib/env";
import { addSystemUser, buildLoginUrl, exchangeCode, refreshToken, saveProfile, verifyState } from "@/lib/meta/oauth";
import type { Store } from "@/lib/meta/store";

const conn = { id: "c1", kind: "system_user", name: "BM", fb_user_id: "u1", fb_business_id: "b1", token_expires_at: null, status: "ok", last_error: null, last_sync_at: null, created_by: null } as const;
const fakeDb = (over: Partial<Store> = {}) =>
  ({
    findConnection: vi.fn().mockResolvedValue(null),
    insertConnection: vi.fn().mockResolvedValue(conn),
    patchConnection: vi.fn().mockResolvedValue(undefined),
    setFbName: vi.fn().mockResolvedValue(undefined),
    ...over,
  }) as unknown as Store;

describe("oauth", () => {
  it("buildLoginUrl uses scopes, state and redirect_uri", () => {
    const u = new URL(buildLoginUrl("abc"));
    expect(u.searchParams.get("state")).toBe("abc");
    expect(u.searchParams.get("scope")).toBe(
      "ads_management,ads_read,business_management,pages_show_list,pages_read_engagement,pages_manage_ads,instagram_basic,catalog_management",
    );
    expect(u.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/meta/oauth/callback");
  });

  it("buildLoginUrl with META_LOGIN_CONFIG_ID uses config_id and not scope", () => {
    env.META_LOGIN_CONFIG_ID = "999";
    try {
      const u = new URL(buildLoginUrl("abc"));
      expect(u.searchParams.get("config_id")).toBe("999");
      expect(u.searchParams.has("scope")).toBe(false);
    } finally {
      delete env.META_LOGIN_CONFIG_ID;
    }
  });

  it("exchangeCode swaps code→short and short→long, in that order", async () => {
    const calls: Record<string, unknown>[] = [];
    const g = vi.fn(async (_t: string, _p: string, o: { params: Record<string, unknown> }) => {
      calls.push(o.params);
      return o.params.code ? { access_token: "curto" } : { access_token: "longo", expires_in: 5000 };
    });
    const r = await exchangeCode("cod", { graph: g as never });
    expect(calls[0].code).toBe("cod");
    expect(calls[1].grant_type).toBe("fb_exchange_token");
    expect(calls[1].fb_exchange_token).toBe("curto");
    expect(r.token).toBe("longo");
    expect(r.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 4_000_000);
  });

  it("exchangeCode without expires_in returns expiresAt null", async () => {
    const g = vi.fn(async () => ({ access_token: "x" }));
    expect((await exchangeCode("c", { graph: g as never })).expiresAt).toBeNull();
  });

  const ALL_SCOPES = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list"];
  const debug = (over: Record<string, unknown> = {}) => ({ data: { app_id: "outroapp", user_id: "su1", is_valid: true, scopes: ALL_SCOPES, granular_scopes: [{ scope: "business_management", target_ids: ["b1"] }], ...over } });

  it("addSystemUser rejects a token missing a required permission, without saving", async () => {
    const db = fakeDb();
    const g = vi.fn(async () => debug({ scopes: ["ads_read"] }));
    await expect(addSystemUser("tok", {}, { graph: g as never, db })).rejects.toThrow(/Faltam permissões no token: ads_management/);
    expect(db.insertConnection).not.toHaveBeenCalled();
  });

  it("addSystemUser: token only; the BM comes from the token and a token from another app stores the app_id (without proof)", async () => {
    const db = fakeDb();
    const seen: { path: string; appSecret: unknown }[] = [];
    const g = vi.fn(async (_t: string, path: string, o: { appSecret?: unknown }) => {
      seen.push({ path, appSecret: o.appSecret });
      if (path === "debug_token") {
        if (o.appSecret === undefined) throw new MetaError("x", 100, "invalid", "x", undefined, undefined, "Invalid appsecret_proof");
        return debug();
      }
      return { name: "Minha BM" };
    });
    const c = await addSystemUser("tok", {}, { graph: g as never, db });
    const row = (db.insertConnection as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(row.token_enc).not.toContain("tok");
    expect(row).toMatchObject({ kind: "system_user", fb_user_id: "su1", fb_business_id: "b1", name: "Minha BM", app_id: "outroapp" });
    expect(seen.map((x) => x.appSecret)).toEqual([undefined, "", "", ""]); // 1st with the env proof, then without (debug, name and BM)
    expect(db.setFbName).toHaveBeenCalledWith(c.id, "Minha BM");
    expect(c).not.toHaveProperty("token_enc");
  });

  it("addSystemUser uses the nickname when provided", async () => {
    const db = fakeDb();
    const g = vi.fn(async (_t: string, path: string) => (path === "debug_token" ? debug() : { name: "Minha BM" }));
    await addSystemUser("tok", { name: "  Loja X " }, { graph: g as never, db });
    expect((db.insertConnection as ReturnType<typeof vi.fn>).mock.calls[0][0].name).toBe("Loja X");
  });

  it("refreshToken replaces the token of the same connection and rejects a token from another system user", async () => {
    const base = { id: "c1", kind: "system_user", fb_business_id: "b1", token_enc: "x", fb_user_id: "su1" };
    const ok = fakeDb({ getConnection: vi.fn().mockResolvedValue(base) });
    await refreshToken("c1", "novo", { graph: vi.fn(async () => debug()) as never, db: ok });
    expect(ok.patchConnection).toHaveBeenCalledWith("c1", expect.objectContaining({ status: "ok", last_error: null, app_id: "outroapp" }));
    const other = fakeDb({ getConnection: vi.fn().mockResolvedValue(base) });
    await expect(refreshToken("c1", "novo", { graph: vi.fn(async () => debug({ user_id: "su2" })) as never, db: other })).rejects.toThrow(/outro usuário/);
    expect(other.patchConnection).not.toHaveBeenCalled();
  });

  it("saveProfile reconnects an existing connection instead of duplicating it", async () => {
    const db = fakeDb({ findConnection: vi.fn().mockResolvedValue({ ...conn, id: "c9" }) });
    await saveProfile({ fbUserId: "u1", name: "Eu", token: "t", expiresAt: null, createdBy: "d" }, db);
    expect(db.insertConnection).not.toHaveBeenCalled();
    expect(db.patchConnection).toHaveBeenCalledWith("c9", expect.objectContaining({ status: "ok", last_error: null }));
    expect((db.patchConnection as ReturnType<typeof vi.fn>).mock.calls[0][1]).not.toHaveProperty("name"); // custom name preserved
  });

  it("verifyState rejects a state that differs from the cookie or is missing", () => {
    expect(verifyState("a".repeat(64), "a".repeat(64))).toBe(true);
    expect(verifyState("a".repeat(64), "b".repeat(64))).toBe(false);
    expect(verifyState(undefined, "abc")).toBe(false);
    expect(verifyState("abc", null)).toBe(false);
    expect(verifyState("abc", "abcd")).toBe(false);
  });
});
