import { describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { REQUIRED_PERMISSIONS } from "@/lib/meta/errors";
import type { Store } from "@/lib/meta/store";
import { createSystemUser, listBms, assetsSummary } from "@/lib/meta/system-user";

const cred = { appId: "555", appSecret: "segredo-do-app", token: "tok-admin" };
const conn = { id: "novo", kind: "system_user", name: "AdsForge" };
const fakeDb = () =>
  ({
    findConnection: vi.fn().mockResolvedValue(null),
    insertConnection: vi.fn().mockResolvedValue(conn),
    patchConnection: vi.fn().mockResolvedValue(undefined),
    setFbName: vi.fn().mockResolvedValue(undefined),
  }) as unknown as Store;

type Call = { token: string; path: string; method?: string; params?: Record<string, unknown>; appSecret?: unknown };

// fake graph: answers by path; `fail` lists paths that return a Meta error
function fakeMeta(o: { existing?: { id: string; name: string; role: string }[]; fail?: string[]; accounts?: string[] | null; pages?: string[] } = {}) {
  const calls: Call[] = [];
  const metaError = () => new MetaError("x", 100, "invalid", "x", undefined, undefined, "Invalid parameter");
  const graph = vi.fn(async (token: string, path: string, opts: { method?: string; params?: Record<string, unknown>; appSecret?: unknown } = {}) => {
    calls.push({ token, path, method: opts.method, params: opts.params, appSecret: opts.appSecret });
    if (o.fail?.includes(path)) throw metaError();
    if (path === "bm1/system_users") return { id: "su9" };
    if (path.endsWith("/applications")) return { success: true };
    if (path.endsWith("/access_tokens")) return { access_token: "tok-su" };
    if (path === "debug_token") return { data: { app_id: "555", user_id: "su9", is_valid: true, scopes: [...REQUIRED_PERMISSIONS] } };
    if (path === "bm1") return { name: "Minha BM" };
    if (path.endsWith("/assigned_users")) return { success: true };
    throw new Error(`unexpected path ${path}`);
  });
  const graphPaged = vi.fn(async (token: string, path: string, params: Record<string, unknown>, opts: { appSecret?: unknown } = {}) => {
    calls.push({ token, path, params, appSecret: opts.appSecret });
    if (path === "me/businesses") return [{ id: "bm1", name: "Minha BM" }, { id: "bm2" }];
    if (path === "bm1/system_users") return o.existing ?? [];
    if (path === "bm1/owned_ad_accounts") { if (o.accounts === null) throw metaError(); return (o.accounts ?? ["act_1", "act_2"]).map((id) => ({ id })); }
    if (path === "bm1/owned_pages") return (o.pages ?? ["p1"]).map((id) => ({ id }));
    throw new Error(`caminho inesperado ${path}`);
  });
  return { calls, deps: { graph: graph as never, graphPaged: graphPaged as never } };
}

describe("assisted system user creation", () => {
  it("listBms reads me/businesses with the app secret and falls back to the id when the name is missing", async () => {
    const m = fakeMeta();
    expect(await listBms(cred, m.deps)).toEqual([{ id: "bm1", name: "Minha BM" }, { id: "bm2", name: "bm2" }]);
    expect(m.calls[0]).toMatchObject({ token: "tok-admin", path: "me/businesses", appSecret: "segredo-do-app" });
  });

  it("creates the Admin system user, generates the token for the connection app, saves and assigns the assets", async () => {
    const m = fakeMeta();
    const db = fakeDb();
    const r = await createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...m.deps, db, createdBy: "dono1" });
    const post = (p: string) => m.calls.find((c) => c.path === p && c.method === "POST");
    expect(post("bm1/system_users")?.params).toEqual({ name: "AdsForge", role: "ADMIN" });
    expect(post("su9/applications")?.params).toEqual({ business_app: "555" });
    expect(post("su9/access_tokens")?.params).toEqual({ business_app: "555", scope: REQUIRED_PERMISSIONS.join(",") });
    // every call with the admin token carries the proof of the connection app secret (never the env one)
    expect(m.calls.filter((c) => c.token === "tok-admin").every((c) => c.appSecret === "segredo-do-app")).toBe(true);
    const row = (db.insertConnection as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(row).toMatchObject({ kind: "system_user", fb_user_id: "su9", fb_business_id: "bm1", app_id: "555", name: "AdsForge", created_by: "dono1" });
    expect(row.token_enc).not.toContain("tok-su");
    expect(post("act_1/assigned_users")?.params).toEqual({ user: "su9", tasks: ["MANAGE", "ADVERTISE", "ANALYZE"], business: "bm1" });
    expect(post("p1/assigned_users")?.params).toEqual({ user: "su9", tasks: ["ADVERTISE", "ANALYZE"] });
    expect(r).toMatchObject({ connection: { id: "novo" }, accounts: { ok: 2, falha: 0, pendente: 0 }, pages: { ok: 1, falha: 0, pendente: 0 } });
  });

  it("retrying reuses the Admin system user with the same name (the API does not delete it)", async () => {
    const m = fakeMeta({ existing: [{ id: "suX", name: "AdsForge", role: "EMPLOYEE" }, { id: "su7", name: "AdsForge", role: "ADMIN" }] });
    await createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...m.deps, db: fakeDb() });
    expect(m.calls.some((c) => c.path === "bm1/system_users" && c.method === "POST")).toBe(false);
    expect(m.calls.some((c) => c.path === "su7/access_tokens")).toBe(true);
  });

  it("token generation failure: Portuguese error naming the step, nothing saved or assigned", async () => {
    const m = fakeMeta({ fail: ["su9/access_tokens"] });
    const db = fakeDb();
    const p = createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...m.deps, db });
    await expect(p).rejects.toThrow(/^Não deu para gerar o token do usuário do sistema: O Facebook recusou os dados enviados/);
    expect(db.insertConnection).not.toHaveBeenCalled();
    expect(m.calls.some((c) => c.path.endsWith("/assigned_users"))).toBe(false);
  });

  it("installing an already installed app does not abort", async () => {
    const m = fakeMeta({ fail: ["su9/applications"] });
    await expect(createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...m.deps, db: fakeDb() })).resolves.toBeTruthy();
  });

  it("a failed assignment is counted and a list that cannot be read becomes pending", async () => {
    const m = fakeMeta({ fail: ["act_2/assigned_users"] });
    const r = await createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...m.deps, db: fakeDb() });
    expect(r.accounts).toEqual({ ok: 1, falha: 1, pendente: 0 });
    const unlisted = await createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...fakeMeta({ accounts: null }).deps, db: fakeDb() });
    expect(unlisted.accounts).toEqual({ ok: 0, falha: 0, pendente: -1 });
  });

  it("assigns at most 50 accounts and leaves the rest pending", async () => {
    const m = fakeMeta({ accounts: Array.from({ length: 53 }, (_, i) => `act_${i}`) });
    const r = await createSystemUser(cred, { bmId: "bm1", name: "AdsForge" }, { ...m.deps, db: fakeDb() });
    expect(r.accounts).toEqual({ ok: 50, falha: 0, pendente: 3 });
  });

  it("assetsSummary only points to Business Manager when something was not assigned", () => {
    const ok = { ok: 2, falha: 0, pendente: 0 };
    expect(assetsSummary(ok, { ok: 1, falha: 0, pendente: 0 })).toBe(
      "Usuário do sistema criado e conectado. Atribuídas a ele: 2 contas de anúncio e 1 página da BM. Pixels e catálogos, se for usar, atribua no Business Manager.",
    );
    expect(assetsSummary(ok, { ok: 0, falha: 0, pendente: -1 })).toMatch(/não foram atribuídas: termine em Business Manager/);
    expect(assetsSummary({ ok: 1, falha: 1, pendente: 0 }, ok)).toMatch(/1 conta de anúncio .*não foram atribuídas/);
  });
});
