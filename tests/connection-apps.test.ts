import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";
import type { ConnectionAppSecret } from "@/lib/db-types";
import { MetaError } from "@/lib/meta/client";
import {
  encryptAppCredentials,
  resolveConnectionCredentials,
  sanitizeAppError,
  selectAppCandidates,
  withAppFallback,
} from "@/lib/meta/connection-apps";
import { processItem } from "../worker/process-item";
import { fakeDb, mkItem } from "./fake-worker-db";

const proof = (secret: string, token: string) => createHmac("sha256", secret).update(token).digest("hex");

function mkApp(over: Partial<ConnectionAppSecret> & { id: string }): ConnectionAppSecret {
  return {
    connection_id: "c1",
    label: `App ${over.id}`,
    app_id: `10000${over.id}`,
    app_secret_enc: encrypt(`secret-${over.id}`),
    token_enc: encrypt(`token-${over.id}`),
    is_default: false,
    active: true,
    status: "ok",
    last_error: null,
    last_used_at: null,
    created_at: "2026-12-01T00:00:00Z",
    ...over,
  };
}

describe("connection-apps: criptografia e seleção round-robin", () => {
  it("cifra token e app_secret com AES-256-GCM e sanitiza segredos em erros", () => {
    const enc = encryptAppCredentials({ token: "EAA1234567890SECRET", appSecret: "super-secret-app" });
    expect(enc.token_enc).not.toContain("EAA1234567890SECRET");
    expect(enc.app_secret_enc).not.toContain("super-secret-app");
    expect(decrypt(enc.token_enc)).toBe("EAA1234567890SECRET");
    expect(decrypt(enc.app_secret_enc!)).toBe("super-secret-app");

    const sanitized = sanitizeAppError("Erro com EAA1234567890SECRET e access_token=abc123&client_secret=xyz999");
    expect(sanitized).not.toContain("EAA1234567890SECRET");
    expect(sanitized).not.toContain("abc123");
    expect(sanitized).not.toContain("xyz999");
  });

  it("ordena por menor uso (null primeiro, depois mais antigo) e ignora inativos/expirados", () => {
    const a1 = mkApp({ id: "1", is_default: true, last_used_at: "2026-12-01T10:02:00Z" });
    const a2 = mkApp({ id: "2", is_default: false, last_used_at: null });
    const a3 = mkApp({ id: "3", is_default: false, last_used_at: "2026-12-01T10:01:00Z" });
    const a4 = mkApp({ id: "4", active: false, last_used_at: null });
    const a5 = mkApp({ id: "5", status: "expired", last_used_at: null });

    expect(selectAppCandidates([a1, a2, a3, a4, a5]).map((a) => a.id)).toEqual(["2", "3", "1"]);
    // Quando ninguém foi usado ainda, o padrão vai primeiro
    const fresh = [
      mkApp({ id: "b", is_default: false, created_at: "2026-12-01T00:00:00Z" }),
      mkApp({ id: "a", is_default: true, created_at: "2026-12-01T01:00:00Z" }),
    ];
    expect(selectAppCandidates(fresh).map((a) => a.id)).toEqual(["a", "b"]);
  });

  it("resolveConnectionCredentials faz fallback para connections quando não há rows em connection_apps", () => {
    const { credentials, exhaustedReason } = resolveConnectionCredentials([], {
      id: "c1",
      kind: "app",
      name: "Legado",
      token_enc: encrypt("tok-legado"),
      app_secret_enc: encrypt("sec-legado"),
      app_id: "999",
    });
    expect(exhaustedReason).toBeNull();
    expect(credentials).toHaveLength(1);
    expect(credentials[0]).toMatchObject({ id: null, token: "tok-legado", appSecret: "sec-legado" });
  });

  it("withAppFallback alterna em rate_limit e auth, mas não alterna em erro invalid", async () => {
    const apps = [
      mkApp({ id: "a1", is_default: true }),
      mkApp({ id: "a2", is_default: false }),
    ];
    const { credentials } = resolveConnectionCredentials(apps, { id: "c1", kind: "app", token_enc: "x" });
    const failed: string[] = [];
    const succeeded: string[] = [];

    const out = await withAppFallback(
      credentials,
      async (cred) => {
        if (cred.id === "a1") throw new MetaError("limit", 17, "rate_limit", "Limite");
        return `ok-${cred.token}`;
      },
      {
        onFailure: (cred) => void failed.push(cred.id!),
        onSuccess: (cred) => void succeeded.push(cred.id!),
      },
    );
    expect(out).toBe("ok-token-a2");
    expect(failed).toEqual(["a1"]);
    expect(succeeded).toEqual(["a2"]);

    const fnInvalid = vi.fn(async () => {
      throw new MetaError("param", 100, "invalid", "Parâmetro inválido");
    });
    await expect(withAppFallback(credentials, fnInvalid)).rejects.toMatchObject({
      kind: "invalid",
      userMessage: "Parâmetro inválido",
    });
    expect(fnInvalid).toHaveBeenCalledTimes(1);
  });

  it("resolveConnectionCredentials reporta motivo quando todos os apps estão expirados ou inativos", () => {
    const expiredOnly = [mkApp({ id: "1", status: "expired" })];
    expect(resolveConnectionCredentials(expiredOnly, { id: "c1", kind: "app", token_enc: "x" })).toEqual({
      credentials: [],
      exhaustedReason: "auth",
    });
    const inactiveOnly = [mkApp({ id: "2", active: false })];
    expect(resolveConnectionCredentials(inactiveOnly, { id: "c1", kind: "app", token_enc: "x" })).toEqual({
      credentials: [],
      exhaustedReason: "inactive",
    });
  });
});

describe("worker processItem com rodízio e fallback de apps", () => {
  it("alterna round-robin entre apps ativos em itens consecutivos usando o app_secret de cada app", async () => {
    let t = new Date("2026-12-01T12:00:00Z");
    const { db, s } = fakeDb(() => t);
    s.conns.push({ id: "c1", kind: "app", name: "Perfil", token_enc: encrypt("tok-1"), app_secret_enc: encrypt("sec-1"), status: "ok", last_error: null });
    s.connApps.push(
      mkApp({ id: "app1", is_default: true, token_enc: encrypt("tok-1"), app_secret_enc: encrypt("sec-1") }),
      mkApp({ id: "app2", is_default: false, token_enc: encrypt("tok-2"), app_secret_enc: encrypt("sec-2") }),
    );
    s.accounts.push({ id: "A1", fb_account_id: "act_1", connection_id: "c1" });
    s.jobs.push({ id: "J1", name: "Lote", config: {}, status: "queued", total: 2, done: 0, failed: 0, created_by: "U1", created_at: "2026-12-01T11:00:00Z" });
    s.items.push(
      mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } }),
      mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } }),
    );

    const used: { token: string; appSecret?: string | null }[] = [];
    const graph = async (token: string, _path: string, opts: { appSecret?: string | null } = {}) => {
      used.push({ token, appSecret: opts.appSecret });
      return { id: `fb_${used.length}` };
    };

    const it1 = (await db.claimNext([]))!;
    await processItem(it1, { db, graph: graph as never, now: () => t });
    t = new Date(t.getTime() + 2000);
    const it2 = (await db.claimNext([]))!;
    await processItem(it2, { db, graph: graph as never, now: () => t });

    expect(used).toEqual([
      { token: "tok-1", appSecret: "sec-1" },
      { token: "tok-2", appSecret: "sec-2" },
    ]);
    expect(proof(used[0].appSecret!, used[0].token)).not.toBe(proof(used[1].appSecret!, used[1].token));
  });

  it("faz fallback imediato para o próximo app quando um app atinge rate_limit ou auth", async () => {
    const t = new Date("2026-12-01T12:00:00Z");
    const { db, s } = fakeDb(() => t);
    s.conns.push({ id: "c1", kind: "app", name: "Perfil", token_enc: encrypt("tok-1"), app_secret_enc: encrypt("sec-1"), status: "ok", last_error: null });
    s.connApps.push(
      mkApp({ id: "app1", is_default: true, token_enc: encrypt("tok-1"), app_secret_enc: encrypt("sec-1") }),
      mkApp({ id: "app2", is_default: false, token_enc: encrypt("tok-2"), app_secret_enc: encrypt("sec-2") }),
      mkApp({ id: "app3", is_default: false, token_enc: encrypt("tok-3"), app_secret_enc: encrypt("sec-3") }),
    );
    s.accounts.push({ id: "A1", fb_account_id: "act_1", connection_id: "c1" });
    s.jobs.push({ id: "J1", name: "Lote", config: {}, status: "queued", total: 1, done: 0, failed: 0, created_by: "U1", created_at: "2026-12-01T11:00:00Z" });
    s.items.push(mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } }));

    const calls: string[] = [];
    const graph = async (token: string) => {
      calls.push(token);
      if (token === "tok-1") throw new MetaError("rate", 17, "rate_limit", "Limite");
      if (token === "tok-2") throw new MetaError("auth", 190, "auth", "Expirado");
      return { id: "fb_ok" };
    };

    const it1 = (await db.claimNext([]))!;
    const out = await processItem(it1, { db, graph: graph as never, now: () => t });

    expect(out).toBe("done fb_ok");
    expect(calls).toEqual(["tok-1", "tok-2", "tok-3"]);
    expect(s.items[0].status).toBe("done");
    expect(s.conns[0].status).toBe("ok");
    expect(s.connApps.find((a) => a.id === "app1")!.status).toBe("ok");
    expect(s.connApps.find((a) => a.id === "app2")!.status).toBe("expired");
    expect(s.connApps.find((a) => a.id === "app3")!.last_used_at).toBe(t.toISOString());
  });

  it("marca conexão expirada apenas quando todos os apps ativos falham com auth", async () => {
    const t = new Date("2026-12-01T12:00:00Z");
    const { db, s } = fakeDb(() => t);
    s.conns.push({ id: "c1", kind: "app", name: "Perfil Ana", token_enc: encrypt("tok-1"), app_secret_enc: encrypt("sec-1"), status: "ok", last_error: null });
    s.connApps.push(
      mkApp({ id: "app1", is_default: true, token_enc: encrypt("tok-1"), app_secret_enc: encrypt("sec-1") }),
      mkApp({ id: "app2", is_default: false, token_enc: encrypt("tok-2"), app_secret_enc: encrypt("sec-2") }),
    );
    s.accounts.push({ id: "A1", fb_account_id: "act_1", connection_id: "c1" });
    s.jobs.push({ id: "J1", name: "Lote", config: {}, status: "queued", total: 1, done: 0, failed: 0, created_by: "U1", created_at: "2026-12-01T11:00:00Z" });
    s.items.push(mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } }));

    const graph = async () => {
      throw new MetaError("auth", 190, "auth", "Expirado");
    };

    const it1 = (await db.claimNext([]))!;
    await processItem(it1, { db, graph: graph as never, now: () => t });

    expect(s.items[0].status).toBe("failed");
    expect(s.conns[0].status).toBe("expired");
    expect(s.connApps.every((a) => a.status === "expired")).toBe(true);
  });
});
