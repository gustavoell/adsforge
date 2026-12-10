import { describe, expect, it } from "vitest";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";
import type { BulkItem } from "@/lib/db-types";
import { summarizeItems } from "@/lib/queue";
import { processItem } from "../worker/process-item";
import { fakeDb, mkItem } from "./fake-worker-db";

type Call = { method: string; path: string; params: Record<string, unknown>; appSecret?: string | null };
type Handler = (params: Record<string, unknown>) => unknown;
const T0 = new Date("2026-11-22T12:00:00Z");
const JOB_AT = "2026-11-22T11:00:00.500Z";

function setup(routes: Record<string, Handler | Error> = {}) {
  let clock = T0;
  const now = () => clock;
  const { db, s } = fakeDb(now);
  s.conns.push({ id: "c1", name: "Perfil Ana", token_enc: encrypt("tok1"), status: "ok", last_error: null },
    { id: "c2", name: "Perfil Bia", token_enc: encrypt("tok2"), status: "ok", last_error: null });
  s.accounts.push({ id: "A1", fb_account_id: "act_1", connection_id: "c1" }, { id: "A2", fb_account_id: "act_2", connection_id: "c2" },
    { id: "A3", fb_account_id: "act_3", connection_id: null });
  s.jobs.push({ id: "J1", name: "Lote", config: {}, status: "queued", total: 0, done: 0, failed: 0, created_by: "U1", created_at: JOB_AT });
  s.media.push({ id: "M1", kind: "image", storage_path: "m/1.jpg" }, { id: "MV", kind: "video", storage_path: "m/v.mp4" });
  const calls: Call[] = [];
  let seq = 0;
  const graph = async (_token: string, path: string, opts: { method?: string; params?: Record<string, unknown>; appSecret?: string | null } = {}) => {
    const method = opts.method ?? "GET";
    const params = opts.params ?? {};
    calls.push({ method, path, params, appSecret: opts.appSecret });
    const r = routes[`${method} ${path}`];
    if (r instanceof Error) throw r;
    if (r) return r(params);
    if (method === "GET") return { data: [] };
    return { id: `fb${++seq}` };
  };
  const deps = { graph: graph as never, db, now };
  const run = async (until = 50) => {
    for (let i = 0; i < until; i++) {
      const it = await db.claimNext([]);
      if (!it) return;
      await processItem(it, deps);
    }
  };
  return { db, s, calls, deps, run, advance: (ms: number) => { clock = new Date(clock.getTime() + ms); } };
}

const adPayload = (extra: Record<string, unknown> = {}) => ({
  name: "ad", status: "PAUSED", creativeId: "M1", pageId: "PG1", url: "https://loja.test",
  texts: { primaryTexts: ["Texto"], headlines: ["Título"], descriptions: ["Desc"], cta: "SHOP_NOW" }, ...extra,
});

function tree(s: ReturnType<typeof setup>["s"], acc = "A1", adExtra: Record<string, unknown> = {}) {
  const c = mkItem({ job_id: "J1", ad_account_id: acc, level: "campaign", payload: { name: "camp", objective: "OUTCOME_SALES", status: "PAUSED", special_ad_categories: [] } });
  const a = mkItem({ job_id: "J1", ad_account_id: acc, level: "adset", parent_id: c.id, payload: { name: "set", status: "PAUSED", targeting: { geo_locations: { countries: ["BR"] } }, billing_event: "IMPRESSIONS", optimization_goal: "OFFSITE_CONVERSIONS" } });
  const d = mkItem({ job_id: "J1", ad_account_id: acc, level: "ad", parent_id: a.id, payload: adPayload(adExtra) });
  s.items.push(c, a, d);
  return [c, a, d] as const;
}
const get = (s: { items: BulkItem[] }, id: string) => s.items.find((i) => i.id === id)!;
const posts = (calls: Call[]) => calls.filter((c) => c.method === "POST").map((c) => c.path);

describe("processItem", () => {
  it("creates campaign → ad set → ad in order, using the parent's fb_id", async () => {
    const t = setup({ "POST act_1/adimages": () => ({ images: { bytes: { hash: "h" } } }) });
    const [c, a, d] = tree(t.s);
    await t.run();
    expect(posts(t.calls)).toEqual(["act_1/campaigns", "act_1/adsets", "act_1/adimages", "act_1/adcreatives", "act_1/ads"]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "fb1" });
    const setCall = t.calls.find((x) => x.path === "act_1/adsets")!;
    expect(setCall.params).toMatchObject({ campaign_id: "fb1", billing_event: "IMPRESSIONS", status: "PAUSED" });
    const adCall = t.calls.find((x) => x.path === "act_1/ads")!;
    expect(adCall.params).toMatchObject({ adset_id: "fb2", creative: { creative_id: "fb3" }, status: "PAUSED" });
    expect(get(t.s, d.id)).toMatchObject({ status: "done", fb_id: "fb4" });
    expect(get(t.s, a.id).status).toBe("done");
    expect(t.s.jobs[0]).toMatchObject({ status: "done", done: 3, failed: 0 });
    expect(t.s.activity).toEqual([expect.objectContaining({ user_id: "U1", action: "bulk.concluir", result: "ok" })]);
  });

  it("rate_limit schedules next_attempt_at with backoff and does not mark failed", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 17, "rate_limit", "Limite") });
    const [c] = tree(t.s);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "pending", attempts: 1, next_attempt_at: new Date(T0.getTime() + 30_000).toISOString() });
    expect(t.s.jobs[0].status).toBe("running");
  });

  it("after 5 attempts it fails and the children get 'Item pai falhou'", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 17, "rate_limit", "Limite") });
    const [c, a, d] = tree(t.s);
    get(t.s, c.id).attempts = 4;
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", error: "Limite" });
    expect(get(t.s, a.id)).toMatchObject({ status: "failed", error: "Item pai falhou" });
    expect(get(t.s, d.id)).toMatchObject({ status: "failed", error: "Item pai falhou" });
    expect(t.s.jobs[0]).toMatchObject({ status: "failed", failed: 3 });
  });

  it("auth fails the pending items of the same connection and leaves another connection's intact", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 190, "auth", "Token") });
    const [c1, a1] = tree(t.s, "A1");
    const other = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } });
    const [c2] = tree(t.s, "A2");
    t.s.items.push(other);
    const it = (await t.db.claimNext(["A2"]))!;
    expect(it.id).toBe(c1.id);
    await processItem(it, t.deps);
    const msg = "Reconecte a conexão Perfil Ana";
    expect(get(t.s, c1.id)).toMatchObject({ status: "failed", error: msg, error_kind: "conexao" });
    expect(get(t.s, a1.id)).toMatchObject({ status: "failed" });
    expect(get(t.s, other.id)).toMatchObject({ status: "failed", error: msg, error_kind: "conexao" });
    expect(get(t.s, c2.id).status).toBe("pending");
    expect(t.s.conns[0]).toMatchObject({ status: "expired" });
    expect(t.s.conns[1].status).toBe("ok");
  });

  it("no permission on the account stops that account's other items and leaves other accounts alone", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 200, "permission", "Sem acesso à conta") });
    const [c1, a1] = tree(t.s, "A1");
    const other = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } });
    const [c2] = tree(t.s, "A2");
    t.s.items.push(other);
    const it = (await t.db.claimNext(["A2"]))!;
    expect(it.id).toBe(c1.id);
    await processItem(it, t.deps);
    expect(get(t.s, c1.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(get(t.s, c1.id).error).toContain("Sem permissão na Meta para esta conta");
    expect(get(t.s, a1.id).status).toBe("failed");
    expect(get(t.s, other.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(get(t.s, c2.id).status).toBe("pending");
    expect(t.s.conns.every((c) => c.status === "ok")).toBe(true); // a permission error does not take down the connection
  });

  it("invalid fails with Meta's userMessage", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 100, "invalid", "Orçamento baixo demais") });
    const [c] = tree(t.s);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", error: "Orçamento baixo demais", error_kind: "outro" });
  });

  it("a Meta failure stores code, subcode, title, message and original; cascaded children get no detail", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 100, "invalid", "Orçamento baixo demais", 1487390, "Orçamento", "Invalid parameter") });
    const [c, a] = tree(t.s);
    get(t.s, a.id).error_code = 17; // from a previous run
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({
      status: "failed", error_code: 100, error_subcode: 1487390, error_user_title: "Orçamento", error_user_msg: "Orçamento baixo demais", error_raw: "Invalid parameter",
    });
    expect(get(t.s, a.id)).toMatchObject({ status: "failed", error: "Item pai falhou", error_code: null, error_raw: null });
  });

  it("a retry keeps Meta's detail and a later success clears it; without error_user_msg the original is not repeated", async () => {
    let failOnce = true;
    const t = setup({ "POST act_1/campaigns": () => { if (failOnce) { failOnce = false; throw new MetaError("x", 17, "rate_limit", "User request limit reached", 2446079, undefined, "User request limit reached"); } return { id: "c1" }; } });
    const [c] = tree(t.s);
    await t.run(1);
    expect(get(t.s, c.id)).toMatchObject({ status: "pending", error_code: 17, error_subcode: 2446079, error_user_title: null, error_user_msg: null, error_raw: "User request limit reached" });
    t.advance(60_000);
    await t.run(1);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", error: null, error_code: null, error_subcode: null, error_raw: null });
  });

  it("a network failure (code 0) does not become a Meta code", async () => {
    const t = setup({ "GET act_1/campaigns": new MetaError("Falha de rede ao falar com a Meta", 0, "temporary", "Erro ao falar com a Meta.") });
    const [c] = tree(t.s);
    Object.assign(get(t.s, c.id), { needs_check: true, attempts: 4 });
    await t.run(1);
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", error_code: null, error_user_msg: null, error_raw: null });
  });

  it("an item with fb_id does not call Meta again", async () => {
    const t = setup();
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", fb_id: "999", payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(t.calls).toEqual([]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "999" });
  });

  it("existing campaign (already done with fb_id): only the ad set is created, no campaign POST", async () => {
    const t = setup();
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", fb_id: "999", status: "done", payload: { existing: true } });
    const a = mkItem({ job_id: "J1", ad_account_id: "A1", level: "adset", parent_id: c.id, payload: { name: "set", status: "PAUSED", targeting: {}, billing_event: "IMPRESSIONS", optimization_goal: "LINK_CLICKS" } });
    t.s.items.push(c, a);
    await t.run();
    expect(posts(t.calls)).toEqual(["act_1/adsets"]);
    expect(t.calls.find((x) => x.method === "POST")!.params.campaign_id).toBe("999");
  });

  it("an orphaned running item (>10 min) with a same-name object on Meta is adopted without POST", async () => {
    const t = setup({
      "GET act_1/campaigns": () => ({ data: [
        { id: "velho", name: "camp", created_time: "2026-11-22T07:59:00-0300" },
        { id: "achado", name: "camp", created_time: "2026-11-22T08:00:00-0300" },
      ] }),
    });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(posts(t.calls)).toEqual([]);
    expect(t.calls[0].params).toMatchObject({ filtering: [{ field: "name", operator: "EQUAL", value: "camp" }] });
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "achado" });
  });

  it("the same-name lookup follows pages beyond the first until it finds this job's object", async () => {
    const oldOnes = Array.from({ length: 100 }, (_, i) => ({ id: `velho${i}`, name: "camp", created_time: "2026-11-01T08:00:00-0300" }));
    const t = setup({
      "GET act_1/campaigns": (p) => p.after === "C1"
        ? { data: [{ id: "achado", name: "camp", created_time: "2026-11-22T08:30:00-0300" }] }
        : { data: oldOnes, paging: { cursors: { after: "C1" }, next: "https://graph.facebook.com/v27.0/act_1/campaigns?after=C1" } },
    });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(posts(t.calls)).toEqual([]);
    expect(t.calls.map((x) => x.params.after)).toEqual([undefined, "C1"]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "achado" });
  });

  it("the same-name lookup stops at the last page (no paging.next) and creates only once", async () => {
    const t = setup({ "GET act_1/campaigns": () => ({ data: [{ id: "velho", name: "camp", created_time: "2026-11-01T08:00:00-0300" }], paging: { cursors: { after: "C1" } } }) });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(t.calls.map((x) => `${x.method} ${x.path}`)).toEqual(["GET act_1/campaigns", "POST act_1/campaigns"]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "fb1" });
  });

  it("a same-name lookup that exhausts the page limit fails without creating (a duplicate cannot be ruled out)", async () => {
    const t = setup({ "GET act_1/campaigns": () => ({ data: [{ id: "velho", name: "camp", created_time: "2026-11-01T08:00:00-0300" }], paging: { cursors: { after: "C" }, next: "https://graph.facebook.com/v27.0/act_1/campaigns?after=C" } }) });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(posts(t.calls)).toEqual([]);
    expect(t.calls).toHaveLength(20);
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", needs_check: true });
  });

  it("does not adopt a same-name object another item of the job already uses", async () => {
    const t = setup({ "GET act_1/campaigns": () => ({ data: [{ id: "irmao", name: "camp", created_time: "2026-11-22T08:30:00-0300" }] }) });
    t.s.items.push(mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "done", fb_id: "irmao" }));
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "fb1" });
  });

  it("does not adopt an object an item of ANOTHER job already uses", async () => {
    const t = setup({ "GET act_1/campaigns": () => ({ data: [{ id: "irmao", name: "camp", created_time: "2026-11-22T08:30:00-0300" }] }) });
    t.s.jobs.push({ ...t.s.jobs[0], id: "J0", status: "done" });
    t.s.items.push(mkItem({ job_id: "J0", ad_account_id: "A1", level: "campaign", name: "camp", status: "done", fb_id: "irmao" }));
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "fb1" });
  });

  it("running for less than 10 min is not claimed again", async () => {
    const t = setup();
    t.s.items.push(mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", status: "running", started_at: new Date(T0.getTime() - 60_000).toISOString() }));
    expect(await t.db.claimNext([])).toBeNull();
  });

  it("an orphan without a same-name object on Meta is created only once", async () => {
    const t = setup();
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", status: "running",
      started_at: new Date(T0.getTime() - 11 * 60_000).toISOString(), payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(t.calls.map((x) => `${x.method} ${x.path}`)).toEqual(["GET act_1/campaigns", "POST act_1/campaigns"]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "fb1", needs_check: false });
  });

  it("a temporary error on write searches by name and adopts what it finds", async () => {
    let created = false;
    const t = setup({
      "POST act_1/campaigns": () => { created = true; throw new MetaError("x", 2, "temporary", "Instável"); },
      "GET act_1/campaigns": () => ({ data: created ? [{ id: "real", name: "camp", created_time: "2026-11-22T08:30:00-0300" }] : [] }),
    });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(posts(t.calls)).toEqual(["act_1/campaigns"]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "real" });
  });

  it("a temporary error without a same-name object reschedules and checks again before the next POST", async () => {
    let fail = true;
    const t = setup({
      "POST act_1/campaigns": () => { if (fail) { fail = false; throw new MetaError("x", 2, "temporary", "Instável"); } return { id: "novo" }; },
    });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    // re-check only after 3 min (Meta's listing is eventually consistent)
    expect(get(t.s, c.id)).toMatchObject({ status: "pending", attempts: 1, needs_check: true, next_attempt_at: new Date(T0.getTime() + 180_000).toISOString() });
    t.advance(31_000);
    await t.run();
    expect(t.calls).toHaveLength(2);
    t.advance(150_000);
    await t.run();
    expect(t.calls.map((x) => `${x.method} ${x.path}`)).toEqual(["POST act_1/campaigns", "GET act_1/campaigns", "GET act_1/campaigns", "POST act_1/campaigns"]);
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "novo" });
  });

  it("an error outside Meta is classed as AdsForge Infra, on retry and after the 5th attempt", async () => {
    const t = setup({ "POST act_1/campaigns": new Error("banco fora do ar") });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "pending", attempts: 1, error_kind: "infra" });
    get(t.s, c.id).attempts = 4;
    t.advance(10 * 60_000);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", error: "Falha inesperada no worker.", error_kind: "infra" });
  });

  it("an uncertain write that exhausts attempts keeps needs_check: the user's retry checks before POST", async () => {
    const t = setup({ "POST act_1/campaigns": new MetaError("x", 2, "temporary", "Instável") });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", attempts: 4, payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", error: "Instável", needs_check: true });
    Object.assign(get(t.s, c.id), { status: "pending", attempts: 0, error: null });
    t.calls.length = 0;
    await t.run();
    expect(t.calls[0]).toMatchObject({ method: "GET", path: "act_1/campaigns" });
  });

  it("auth during the lookup of a needs_check item keeps needs_check for the retry", async () => {
    let auth = true;
    const t = setup({ "GET act_1/campaigns": () => { if (auth) { auth = false; throw new MetaError("x", 190, "auth", "Token"); } return { data: [] }; } });
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", name: "camp", needs_check: true, payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", needs_check: true });
    Object.assign(get(t.s, c.id), { status: "pending", error: null });
    t.calls.length = 0;
    await t.run();
    expect(t.calls.map((x) => `${x.method} ${x.path}`)).toEqual(["GET act_1/campaigns", "POST act_1/campaigns"]);
  });

  it("a run whose item was taken by another claim before POST does not POST", async () => {
    const t = setup();
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } });
    t.s.items.push(c);
    const it = (await t.db.claimNext([]))!;
    const orig = t.db.getAccount;
    t.db.getAccount = async (id) => { get(t.s, c.id).claim_token = "outra"; return orig(id); };
    expect(await processItem(it, t.deps)).toMatch(/abandonado/);
    expect(t.calls).toEqual([]);
  });

  it("finish of a stale run does not overwrite the newer run's result", async () => {
    const c = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } });
    const t = setup({ "POST act_1/campaigns": () => {
      Object.assign(get(t.s, c.id), { claim_token: "B", status: "done", fb_id: "deB" });
      return { id: "deA" };
    } });
    t.s.items.push(c);
    await t.run();
    expect(get(t.s, c.id)).toMatchObject({ status: "done", fb_id: "deB", claim_token: "B" });
  });

  it("an account without connection fails without calling Meta", async () => {
    const t = setup();
    const c = mkItem({ job_id: "J1", ad_account_id: "A3", level: "campaign", payload: { status: "PAUSED" } });
    t.s.items.push(c);
    await t.run();
    expect(t.calls).toEqual([]);
    expect(get(t.s, c.id)).toMatchObject({ status: "failed", error: "Esta conta não tem mais conexão. Reconecte e tente de novo.", error_kind: "outro" });
  });

  it("status comes only from the payload: ACTIVE if chosen, PAUSED if missing", async () => {
    const t = setup();
    t.s.items.push(
      mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { name: "x", status: "ACTIVE" } }),
      mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { name: "y" } }),
    );
    await t.run();
    expect(t.calls.map((x) => x.params.status)).toEqual(["ACTIVE", "PAUSED"]);
  });

  it("media already in media_uploads is not uploaded again", async () => {
    const t = setup();
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
    tree(t.s);
    await t.run();
    expect(posts(t.calls)).not.toContain("act_1/adimages");
    expect(t.s.downloads).toEqual([]);
    const cr = t.calls.find((x) => x.path === "act_1/adcreatives")!;
    expect(cr.params).toEqual({
      name: expect.any(String),
      degrees_of_freedom_spec: { creative_features_spec: { product_extensions: { enroll_status: "OPT_OUT" } } },
      object_story_spec: { page_id: "PG1", link_data: {
        image_hash: "h1", link: "https://loja.test", message: "Texto", name: "Título", description: "Desc",
        call_to_action: { type: "SHOP_NOW", value: { link: "https://loja.test" } },
      } },
    });
  });

  it("a new image is uploaded as bytes and the hash goes to media_uploads", async () => {
    const t = setup({ "POST act_1/adimages": () => ({ images: { bytes: { hash: "hx" } } }) });
    tree(t.s);
    await t.run();
    expect(t.calls.find((x) => x.path === "act_1/adimages")!.params).toEqual({ bytes: Buffer.from("img").toString("base64") });
    expect(t.s.uploads).toEqual([{ media_id: "M1", ad_account_id: "A1", fb_hash: "hx", fb_video_id: null }]);
  });

  it("a video not ready reschedules +30 s without counting an attempt; once ready uses video_data", async () => {
    let ready = false;
    const t = setup({
      "POST act_1/advideos": () => ({ id: "v1" }),
      "GET v1": () => ({ status: { video_status: ready ? "ready" : "processing" }, picture: "https://pic.test/p.jpg" }),
    });
    const [, , d] = tree(t.s, "A1", { creativeId: "MV", instagramId: "IG1" });
    await t.run();
    expect(get(t.s, d.id)).toMatchObject({ status: "pending", attempts: 0, next_attempt_at: new Date(T0.getTime() + 30_000).toISOString() });
    expect(t.calls.find((x) => x.path === "act_1/advideos")!.params).toEqual({ file_url: "https://storage.test/m/v.mp4?exp=3600" });
    ready = true;
    t.advance(30_000);
    await t.run();
    expect(posts(t.calls).filter((p) => p === "act_1/advideos")).toHaveLength(1);
    const cr = t.calls.find((x) => x.path === "act_1/adcreatives")!;
    expect(cr.params.object_story_spec).toEqual({ page_id: "PG1", instagram_user_id: "IG1", video_data: {
      video_id: "v1", image_url: "https://pic.test/p.jpg", message: "Texto", title: "Título", link_description: "Desc",
      call_to_action: { type: "SHOP_NOW", value: { link: "https://loja.test" } },
    } });
    expect(get(t.s, d.id).status).toBe("done");
  });

  it("waiting for the video after a Meta limit clears the error: the Queue does not show the item as waiting on Meta", async () => {
    let throttle = true;
    const t = setup({
      "POST act_1/advideos": () => ({ id: "v1" }),
      "GET v1": () => { if (throttle) { throttle = false; throw new MetaError("x", 17, "rate_limit", "Limite"); } return { status: { video_status: "processing" } }; },
    });
    const [, , d] = tree(t.s, "A1", { creativeId: "MV" });
    await t.run();
    expect(get(t.s, d.id)).toMatchObject({ status: "pending", error_kind: "limite", error_code: 17 });
    t.advance(30_000);
    await t.run();
    expect(get(t.s, d.id)).toMatchObject({ status: "pending", error: null, error_kind: null, error_code: null, payload: expect.objectContaining({ video_waits: 1 }) });
    expect(summarizeItems([get(t.s, d.id)], t.deps.now().getTime()).resumesAt).toBeNull();
  });

  it("a ready video without a thumbnail yet keeps waiting, without failing", async () => {
    let pic: string | undefined = undefined;
    const t = setup({ "POST act_1/advideos": () => ({ id: "v1" }), "GET v1": () => ({ status: { video_status: "ready" }, picture: pic }) });
    const [, , d] = tree(t.s, "A1", { creativeId: "MV" });
    await t.run();
    expect(get(t.s, d.id)).toMatchObject({ status: "pending", attempts: 0 });
    pic = "https://pic.test/p.jpg";
    t.advance(30_000);
    await t.run();
    expect(get(t.s, d.id).status).toBe("done");
  });

  it("a video with a thumbnail sends the thumbnail image to /adimages and uses video_data.image_hash without image_url", async () => {
    const t = setup({
      "POST act_1/advideos": () => ({ id: "v1" }), "GET v1": () => ({ status: { video_status: "ready" }, picture: "https://pic.test/p.jpg" }),
      "POST act_1/adimages": () => ({ images: { bytes: { hash: "hcapa" } } }),
    });
    t.s.media.find((m) => m.id === "MV")!.thumbnail_media_id = "M1";
    tree(t.s, "A1", { creativeId: "MV" });
    await t.run();
    expect(t.s.downloads).toEqual(["m/1.jpg"]);
    expect(t.s.uploads).toContainEqual({ media_id: "M1", ad_account_id: "A1", fb_hash: "hcapa", fb_video_id: null });
    expect(t.calls.find((x) => x.path === "act_1/adcreatives")!.params.object_story_spec).toEqual({ page_id: "PG1", video_data: {
      video_id: "v1", image_hash: "hcapa", message: "Texto", title: "Título", link_description: "Desc",
      call_to_action: { type: "SHOP_NOW", value: { link: "https://loja.test" } },
    } });
  });

  it("a thumbnail already uploaded to the account is not uploaded again; with several texts it goes as thumbnail_hash", async () => {
    const t = setup({ "GET v1": () => ({ status: { video_status: "ready" }, picture: "https://pic.test/p.jpg" }) });
    t.s.media.find((m) => m.id === "MV")!.thumbnail_media_id = "M1";
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null }, { media_id: "MV", ad_account_id: "A1", fb_hash: null, fb_video_id: "v1" });
    tree(t.s, "A1", { creativeId: "MV", texts: { primaryTexts: ["T1", "T2"], headlines: ["H1"], descriptions: [], cta: "LEARN_MORE" } });
    await t.run();
    expect(posts(t.calls)).not.toContain("act_1/adimages");
    expect(t.s.downloads).toEqual([]);
    expect((t.calls.find((x) => x.path === "act_1/adcreatives")!.params.asset_feed_spec as { videos: unknown }).videos).toEqual([{ video_id: "v1", thumbnail_hash: "h1" }]);
  });

  it("thumbnail deleted after the video was read: falls back to Meta's thumbnail without uploading an image", async () => {
    const t = setup({ "POST act_1/advideos": () => ({ id: "v1" }), "GET v1": () => ({ status: { video_status: "ready" }, picture: "https://pic.test/p.jpg" }) });
    t.s.media.find((m) => m.id === "MV")!.thumbnail_media_id = "APAGADA";
    tree(t.s, "A1", { creativeId: "MV" });
    await t.run();
    expect(posts(t.calls)).not.toContain("act_1/adimages");
    expect(t.calls.find((x) => x.path === "act_1/adcreatives")!.params.object_story_spec).toMatchObject({ video_data: { video_id: "v1", image_url: "https://pic.test/p.jpg" } });
    expect((t.calls.find((x) => x.path === "act_1/adcreatives")!.params.object_story_spec as { video_data: object }).video_data).not.toHaveProperty("image_hash");
  });

  it("a video that never becomes ready fails after 40 waits", async () => {
    const t = setup({ "POST act_1/advideos": () => ({ id: "v1" }), "GET v1": () => ({ status: { video_status: "processing" } }) });
    const [, , d] = tree(t.s, "A1", { creativeId: "MV" });
    for (let i = 0; i < 45; i++) { await t.run(); t.advance(30_000); }
    expect(get(t.s, d.id)).toMatchObject({ status: "failed", error: "O vídeo não terminou de processar na Meta.", attempts: 0 });
    expect(t.calls.filter((x) => x.path === "v1")).toHaveLength(41);
  });

  it("urlTags becomes url_tags on the creative (one text and several)", async () => {
    for (const texts of [undefined, { primaryTexts: ["T1", "T2"], headlines: ["H"], descriptions: [], cta: "LEARN_MORE" }]) {
      const t = setup();
      t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
      tree(t.s, "A1", { urlTags: "utm_source=facebook&utm_content={{ad.name}}", ...(texts ? { texts } : {}) });
      await t.run();
      expect(t.calls.find((x) => x.path === "act_1/adcreatives")!.params.url_tags).toBe("utm_source=facebook&utm_content={{ad.name}}");
    }
  });

  it("more than one text uses asset_feed_spec", async () => {
    const t = setup();
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
    tree(t.s, "A1", { texts: { primaryTexts: ["T1", "T2"], headlines: ["H1"], descriptions: [], cta: "LEARN_MORE", displayLink: "loja.test" } });
    await t.run();
    const cr = t.calls.find((x) => x.path === "act_1/adcreatives")!;
    expect(cr.params).toEqual({
      name: expect.any(String),
      degrees_of_freedom_spec: { creative_features_spec: { product_extensions: { enroll_status: "OPT_OUT" } } },
      object_story_spec: { page_id: "PG1" },
      asset_feed_spec: {
        bodies: [{ text: "T1" }, { text: "T2" }], titles: [{ text: "H1" }],
        link_urls: [{ website_url: "https://loja.test", display_url: "loja.test" }], images: [{ hash: "h1" }],
        call_to_action_types: ["LEARN_MORE"], ad_formats: ["SINGLE_IMAGE"], optimization_type: "DEGREES_OF_FREEDOM",
      },
    });
  });

  it("an already created creative is not recreated on an ad retry", async () => {
    let fail = true;
    const t = setup({ "POST act_1/ads": () => { if (fail) { fail = false; throw new MetaError("x", 17, "rate_limit", "Limite"); } return { id: "ad1" }; } });
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
    const [, , d] = tree(t.s);
    await t.run();
    t.advance(31_000);
    await t.run();
    expect(posts(t.calls).filter((p) => p === "act_1/adcreatives")).toHaveLength(1);
    expect(get(t.s, d.id)).toMatchObject({ status: "done", fb_id: "ad1" });
  });

  it("the job ends partial when there are done and failed items", async () => {
    const t = setup({ "POST act_2/campaigns": new MetaError("x", 100, "invalid", "Ruim") });
    t.s.items.push(
      mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { status: "PAUSED" } }),
      mkItem({ job_id: "J1", ad_account_id: "A2", level: "campaign", payload: { status: "PAUSED" } }),
    );
    await t.run();
    expect(t.s.jobs[0]).toMatchObject({ status: "partial", done: 1, failed: 1 });
    expect(t.s.activity).toEqual([expect.objectContaining({ action: "bulk.concluir", result: "erro", detail: { status: "partial", done: 1, failed: 1 } })]);
  });

  it("an 'app' connection sends its own app secret on every call; a profile uses the default (env)", async () => {
    const t = setup();
    t.s.conns.push({ id: "c3", kind: "app", name: "Meu app", token_enc: encrypt("tok3"), app_secret_enc: encrypt("segredo-do-app"), status: "ok", last_error: null });
    t.s.accounts.push({ id: "A4", fb_account_id: "act_4", connection_id: "c3" });
    tree(t.s, "A4");
    tree(t.s, "A1");
    await t.run();
    const app = t.calls.filter((c) => c.path.startsWith("act_4/") || c.path.includes("fb"));
    expect(t.calls.length).toBeGreaterThan(0);
    expect(t.calls.filter((c) => c.path.startsWith("act_4")).every((c) => c.appSecret === "segredo-do-app")).toBe(true);
    expect(t.calls.filter((c) => c.path.startsWith("act_1")).every((c) => c.appSecret === undefined)).toBe(true);
    expect(app.length).toBeGreaterThan(0);
  });
});

// #36: a page refusal only stops that page's ads; never switches pages (docs/conformidade-meta.md)
describe("page refused when creating the creative", () => {
  const refuse = (blockedPage: string, makeError: () => MetaError) => (params: Record<string, unknown>) => {
    if ((params.object_story_spec as { page_id?: string }).page_id === blockedPage) throw makeError();
    return { id: "cr" };
  };
  // account A1 with the tree's ad (PG1) and two pending ads in another already created ad set: one on PG1 and one on PG2
  function scenario(t: ReturnType<typeof setup>) {
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
    const [camp, , ad] = tree(t.s, "A1");
    const set2 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "adset", parent_id: camp.id, status: "done", fb_id: "set2", payload: { name: "set2" } });
    const samePage = mkItem({ job_id: "J1", ad_account_id: "A1", level: "ad", parent_id: set2.id, payload: adPayload({ pageId: "PG1" }) });
    const otherPage = mkItem({ job_id: "J1", ad_account_id: "A1", level: "ad", parent_id: set2.id, payload: adPayload({ pageId: "PG2" }) });
    t.s.items.push(set2, samePage, otherPage);
    return { ad, samePage, otherPage };
  }
  const pagesOf = (calls: Call[]) => calls.filter((c) => c.path === "act_1/adcreatives").map((c) => (c.params.object_story_spec as { page_id: string }).page_id);

  it("a refused permission stops the ads of the same page and lets the account continue with the other pages, without switching pages", async () => {
    const t = setup({ "POST act_1/adcreatives": refuse("PG1", () => new MetaError("x", 200, "permission", "Sem acesso à página")) });
    const { ad, samePage, otherPage } = scenario(t);
    await t.run();
    expect(get(t.s, ad.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(get(t.s, ad.id).error).toContain("A Meta recusou a página ou outro ativo do criativo");
    expect(get(t.s, samePage.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(get(t.s, otherPage.id).status).toBe("done");
    expect(new Set(pagesOf(t.calls))).toEqual(new Set(["PG1", "PG2"])); // no page outside the chosen ones
    expect(pagesOf(t.calls).filter((p) => p === "PG1")).toHaveLength(1); // the 2nd PG1 ad never reaches Meta
  });

  it("an error the classifier labels as page permission (100/1487169) follows the same rule", async () => {
    const t = setup({ "POST act_1/adcreatives": refuse("PG1", () => new MetaError("x", 100, "invalid", "Sem permissão na página", 1487169)) });
    const { ad, samePage, otherPage } = scenario(t);
    await t.run();
    expect(get(t.s, ad.id)).toMatchObject({ status: "failed", error_kind: "pagina_permissao" });
    expect(get(t.s, samePage.id)).toMatchObject({ status: "failed", error_kind: "pagina_permissao" });
    expect(get(t.s, otherPage.id).status).toBe("done");
    expect(pagesOf(t.calls).filter((p) => p === "PG1")).toHaveLength(1);
  });

  it("single page: pending ad sets and campaigns left without ads are not created empty", async () => {
    const t = setup({ "POST act_1/adcreatives": refuse("PG1", () => new MetaError("x", 200, "permission", "Sem acesso à página")) });
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
    const [camp, , ad] = tree(t.s, "A1");
    const set2 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "adset", parent_id: camp.id, payload: { name: "set2", status: "PAUSED" } });
    const ad2 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "ad", parent_id: set2.id, payload: adPayload() });
    const camp2 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "campaign", payload: { name: "camp2", status: "PAUSED" } });
    const set3 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "adset", parent_id: camp2.id, payload: { name: "set3", status: "PAUSED" } });
    const ad3 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "ad", parent_id: set3.id, payload: adPayload() });
    t.s.items.push(set2, ad2, camp2, set3, ad3);
    await t.run();
    expect(get(t.s, ad.id).status).toBe("failed");
    for (const i of [ad2, ad3]) expect(get(t.s, i.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    for (const i of [set2, set3, camp2]) expect(get(t.s, i.id)).toMatchObject({ status: "failed", error_kind: "cascata" });
    expect(posts(t.calls)).toEqual(["act_1/campaigns", "act_1/adsets", "act_1/adcreatives"]);
  });

  it("the cleanup only reaches the parents of stopped ads: a test campaign and a job still being written in the same account stay intact", async () => {
    const t = setup({ "POST act_1/adcreatives": refuse("PG1", () => new MetaError("x", 200, "permission", "Sem acesso à página")) });
    t.s.uploads.push({ media_id: "M1", ad_account_id: "A1", fb_hash: "h1", fb_video_id: null });
    const [, , ad] = tree(t.s, "A1");
    // controlled test campaign: just the campaign, no children, in another job of the same account
    t.s.jobs.push({ id: "JT", name: "[TESTE]", config: {}, status: "queued", total: 1, done: 0, failed: 0, created_by: "U1", created_at: JOB_AT });
    const testCampaign = mkItem({ job_id: "JT", ad_account_id: "A1", level: "campaign", payload: { name: "[TESTE]", status: "PAUSED" } });
    // job still writing its items: the ad set exists, its ad was already written and more are still coming
    t.s.jobs.push({ id: "JP", name: "Gravando", config: {}, status: "publishing", total: 3, done: 0, failed: 0, created_by: "U1", created_at: JOB_AT });
    const campW = mkItem({ job_id: "JP", ad_account_id: "A1", level: "campaign", status: "done", fb_id: "cp", payload: { name: "cp" } });
    const setW = mkItem({ job_id: "JP", ad_account_id: "A1", level: "adset", parent_id: campW.id, payload: { name: "sp", status: "PAUSED" } });
    const adW = mkItem({ job_id: "JP", ad_account_id: "A1", level: "ad", parent_id: setW.id, payload: adPayload() });
    t.s.items.push(testCampaign, campW, setW, adW);
    // stop right after handling the refusal: that is what the cleanup decides (recomputing the job afterwards is a separate matter)
    for (let i = 0; i < 20 && get(t.s, ad.id).status !== "failed"; i++) {
      const it = await t.db.claimNext([]);
      if (!it) break;
      await processItem(it, t.deps);
    }
    expect(get(t.s, ad.id).status).toBe("failed");
    expect(get(t.s, testCampaign.id).status).not.toBe("failed");
    expect(get(t.s, adW.id).status).toBe("failed"); // an ad of the refused page, like those of any job
    expect(get(t.s, setW.id).status).toBe("pending"); // job still being written: other children may still arrive
  });

  it("a catalog creative follows the same rule: stops the refused page, the account continues with the other", async () => {
    const t = setup({ "POST act_1/adcreatives": refuse("PG1", () => new MetaError("x", 200, "permission", "Sem acesso à página")) });
    const catalogCreative = { creativeId: undefined, catalog: { productSetId: "99" } };
    const [camp, , ad] = tree(t.s, "A1", catalogCreative);
    const set2 = mkItem({ job_id: "J1", ad_account_id: "A1", level: "adset", parent_id: camp.id, status: "done", fb_id: "set2", payload: { name: "set2" } });
    const samePage = mkItem({ job_id: "J1", ad_account_id: "A1", level: "ad", parent_id: set2.id, payload: adPayload({ ...catalogCreative, pageId: "PG1" }) });
    const otherPage = mkItem({ job_id: "J1", ad_account_id: "A1", level: "ad", parent_id: set2.id, payload: adPayload({ ...catalogCreative, pageId: "PG2" }) });
    t.s.items.push(set2, samePage, otherPage);
    await t.run();
    expect(get(t.s, ad.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(get(t.s, samePage.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(get(t.s, otherPage.id).status).toBe("done");
    expect(pagesOf(t.calls).filter((p) => p === "PG1")).toHaveLength(1);
  });

  it("Meta instability on the creative reschedules without stopping the page's other ads", async () => {
    const t = setup({ "POST act_1/adcreatives": new MetaError("x", 2, "temporary", "Instável") });
    const { ad, samePage } = scenario(t);
    await t.run();
    expect(get(t.s, ad.id).status).toBe("pending");
    expect(get(t.s, samePage.id).status).toBe("pending");
  });

  it("a refused permission on the ad set still stops the whole account", async () => {
    const t = setup({ "POST act_1/adsets": new MetaError("x", 200, "permission", "Sem acesso à conta") });
    const { ad, otherPage } = scenario(t);
    await t.run();
    expect(get(t.s, ad.id).status).toBe("failed");
    expect(get(t.s, otherPage.id)).toMatchObject({ status: "failed", error_kind: "permissao" });
    expect(t.calls.some((c) => c.path === "act_1/adcreatives")).toBe(false);
  });
});
