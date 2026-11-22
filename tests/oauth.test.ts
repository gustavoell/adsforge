import { describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { env } from "@/lib/env";
import { addSystemUser, buildLoginUrl, exchangeCode, saveProfile, verifyState } from "@/lib/meta/oauth";
import type { Store } from "@/lib/meta/store";

const conn = { id: "c1", kind: "system_user", name: "BM", fb_user_id: "u1", fb_business_id: "b1", token_expires_at: null, status: "ok", last_error: null, last_sync_at: null, created_by: null } as const;
const fakeDb = (over: Partial<Store> = {}) =>
  ({
    findConnection: vi.fn().mockResolvedValue(null),
    insertConnection: vi.fn().mockResolvedValue(conn),
    patchConnection: vi.fn().mockResolvedValue(undefined),
    ...over,
  }) as unknown as Store;

describe("oauth", () => {
  it("buildLoginUrl usa escopos, state e redirect_uri", () => {
    const u = new URL(buildLoginUrl("abc"));
    expect(u.searchParams.get("state")).toBe("abc");
    expect(u.searchParams.get("scope")).toBe(
      "ads_management,ads_read,business_management,pages_show_list,pages_read_engagement,pages_manage_ads,instagram_basic,catalog_management",
    );
    expect(u.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/meta/oauth/callback");
  });

  it("buildLoginUrl com META_LOGIN_CONFIG_ID usa config_id e não scope", () => {
    env.META_LOGIN_CONFIG_ID = "999";
    try {
      const u = new URL(buildLoginUrl("abc"));
      expect(u.searchParams.get("config_id")).toBe("999");
      expect(u.searchParams.has("scope")).toBe(false);
    } finally {
      delete env.META_LOGIN_CONFIG_ID;
    }
  });

  it("exchangeCode troca código→curto e curto→longo, nessa ordem", async () => {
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

  it("exchangeCode sem expires_in devolve expiresAt null", async () => {
    const g = vi.fn(async () => ({ access_token: "x" }));
    expect((await exchangeCode("c", { graph: g as never })).expiresAt).toBeNull();
  });

  it("addSystemUser recusa BM que o token não enxerga, sem salvar", async () => {
    const db = fakeDb();
    const g = vi.fn(async (_t: string, path: string) => {
      if (path === "me") return { id: "u1", name: "Sys" };
      throw new MetaError("x", 100, "invalid", "Sem acesso");
    });
    await expect(addSystemUser("tok", "999", { graph: g as never, db })).rejects.toThrow();
    expect(db.insertConnection).not.toHaveBeenCalled();
  });

  it("addSystemUser salva token cifrado depois de conferir /me e a BM", async () => {
    const db = fakeDb();
    const g = vi.fn(async (_t: string, path: string) => (path === "me" ? { id: "u1", name: "Sys" } : { name: "Minha BM" }));
    const c = await addSystemUser("tok", "b1", { graph: g as never, db });
    const row = (db.insertConnection as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(row.token_enc).not.toContain("tok");
    expect(row).toMatchObject({ kind: "system_user", fb_business_id: "b1", name: "Minha BM" });
    expect(c).not.toHaveProperty("token_enc");
  });

  it("saveProfile reconecta conexão existente em vez de duplicar", async () => {
    const db = fakeDb({ findConnection: vi.fn().mockResolvedValue({ ...conn, id: "c9" }) });
    await saveProfile({ fbUserId: "u1", name: "Eu", token: "t", expiresAt: null, createdBy: "d" }, db);
    expect(db.insertConnection).not.toHaveBeenCalled();
    expect(db.patchConnection).toHaveBeenCalledWith("c9", expect.objectContaining({ status: "ok", last_error: null }));
    expect((db.patchConnection as ReturnType<typeof vi.fn>).mock.calls[0][1]).not.toHaveProperty("name"); // nome personalizado preservado
  });

  it("verifyState recusa state diferente do cookie ou ausente", () => {
    expect(verifyState("a".repeat(64), "a".repeat(64))).toBe(true);
    expect(verifyState("a".repeat(64), "b".repeat(64))).toBe(false);
    expect(verifyState(undefined, "abc")).toBe(false);
    expect(verifyState("abc", null)).toBe(false);
    expect(verifyState("abc", "abcd")).toBe(false);
  });
});
