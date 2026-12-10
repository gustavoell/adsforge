import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { graph, graphPaged, MetaError, META_API_VERSION } from "@/lib/meta/client";

const TOKEN = "SEGREDO_TOKEN_123";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const err = (code: number, extra: Record<string, unknown> = {}, status = 400) =>
  json({ error: { message: "msg Meta", code, ...extra } }, status);

function setup(responses: Response[]) {
  const fetchSpy = vi.fn<typeof fetch>(async () => responses.shift()!);
  const fetchImpl = fetchSpy as unknown as typeof fetch;
  const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
  return { fetchImpl, fetchSpy, sleep };
}

describe("graph", () => {
  it("version", () => expect(META_API_VERSION).toBe("v27.0"));

  it("GET sends params in the query with access_token", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({ ok: 1 })]);
    const r = await graph<{ ok: number }>(TOKEN, "me", { params: { fields: "id" }, fetchImpl, sleep });
    expect(r.ok).toBe(1);
    const url = String(fetchSpy.mock.calls[0][0]);
    expect(url).toContain("https://graph.facebook.com/v27.0/me?");
    expect(url).toContain("fields=id");
    expect(url).toContain(`access_token=${TOKEN}`);
  });

  it("appsecret_proof is the HMAC-SHA256 of the token (and disappears with appSecret null)", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({}), json({})]);
    await graph(TOKEN, "me", { fetchImpl, sleep, appSecret: "segredo" });
    await graph(TOKEN, "oauth/access_token", { fetchImpl, sleep, appSecret: null });
    const proof = createHmac("sha256", "segredo").update(TOKEN).digest("hex");
    expect(String(fetchSpy.mock.calls[0][0])).toContain(`appsecret_proof=${proof}`);
    expect(String(fetchSpy.mock.calls[1][0])).not.toContain("appsecret_proof");
  });

  it("POST sends a form with the token and JSON for objects", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({ id: "1" })]);
    await graph(TOKEN, "act_1/campaigns", { method: "POST", params: { name: "x", targeting: { a: 1 } }, fetchImpl, sleep });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).not.toContain("access_token");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/x-www-form-urlencoded");
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("access_token")).toBe(TOKEN);
    expect(body.get("name")).toBe("x");
    expect(body.get("targeting")).toBe('{"a":1}');
  });

  it("190 -> auth, no token in the message, userMessage from error_user_msg", async () => {
    const { fetchImpl, sleep } = setup([err(190, { error_user_msg: "Token expirou", error_user_title: "Sessão expirada", error_subcode: 463 })]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e).toBeInstanceOf(MetaError);
    expect(e.kind).toBe("auth");
    expect(e.code).toBe(190);
    expect(e.subcode).toBe(463);
    expect(e.userMessage).toBe("Token expirou");
    expect(e.userTitle).toBe("Sessão expirada");
    expect(e.raw).toBe("msg Meta");
    expect(e.message).not.toContain(TOKEN);
    expect(sleep).not.toHaveBeenCalled();
  });

  it.each([4, 17, 32, 613, 80004])("code %i retries 3 times and becomes rate_limit", async (code) => {
    const { fetchImpl, fetchSpy, sleep } = setup([err(code), err(code), err(code), err(code)]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe("rate_limit");
    expect(fetchSpy.mock.calls).toHaveLength(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 4000, 8000]);
  });

  it("recovers after a temporary error", async () => {
    const { fetchImpl, sleep } = setup([err(2, {}, 500), json({ ok: 1 })]);
    expect(await graph(TOKEN, "me", { fetchImpl, sleep })).toEqual({ ok: 1 });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("network error -> temporary without token", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error(`boom https://x?access_token=${TOKEN}`);
    }) as unknown as typeof fetch;
    const sleep = vi.fn(async () => {});
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe("temporary");
    expect(e.message).not.toContain(TOKEN);
  });

  it.each([
    [10, "permission"],
    [200, "permission"],
    [299, "permission"],
    [100, "invalid"],
    [999, "unknown"],
  ])("code %i -> %s", async (code, kind) => {
    const { fetchImpl, sleep } = setup([err(code)]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe(kind);
  });

  it("generic userMessage when there is no message", async () => {
    const { fetchImpl, sleep } = setup([json({}, 400)]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.userMessage).toBe("Erro ao falar com a Meta.");
  });

  it("x-business-use-case-usage with call_count 80 sleeps before returning", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 80, total_cputime: 1, total_time: 1, estimated_time_to_regain_access: 0 }] });
    const { fetchImpl, sleep } = setup([json({ ok: 1 }, 200, { "x-business-use-case-usage": usage })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    expect(sleep).toHaveBeenCalledWith(60_000);
  });

  it("uses estimated_time_to_regain_access in minutes", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 90, estimated_time_to_regain_access: 2 }] });
    const { fetchImpl, sleep } = setup([json({ ok: 1 }, 200, { "x-business-use-case-usage": usage })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    expect(sleep).toHaveBeenCalledWith(120_000);
  });

  it("high x-ad-account-usage sleeps; low does not", async () => {
    const hi = setup([json({}, 200, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 80 }) })]);
    await graph(TOKEN, "me", hi);
    expect(hi.sleep).toHaveBeenCalledWith(60_000);
    const lo = setup([json({}, 200, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 10 }) })]);
    await graph(TOKEN, "me", lo);
    expect(lo.sleep).not.toHaveBeenCalled();
  });

  it("x-ad-account-usage uses reset_time_duration (seconds) when present", async () => {
    const s = setup([json({}, 200, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 95, reset_time_duration: 45 }) })]);
    await graph(TOKEN, "me", s);
    expect(s.sleep).toHaveBeenCalledWith(45_000);
  });

  it("high x-app-usage (app limit) also sleeps", async () => {
    const s = setup([json({}, 200, { "x-app-usage": JSON.stringify({ call_count: 10, total_cputime: 80, total_time: 5 }) })]);
    await graph(TOKEN, "me", s);
    expect(s.sleep).toHaveBeenCalledWith(60_000);
    const lo = setup([json({}, 200, { "x-app-usage": JSON.stringify({ call_count: 10, total_cputime: 20, total_time: 5 }) })]);
    await graph(TOKEN, "me", lo);
    expect(lo.sleep).not.toHaveBeenCalled();
  });
});

describe("time limits", () => {
  it("long throttle (30 min) sleeps at most 120 s", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 99, estimated_time_to_regain_access: 30 }] });
    const { fetchImpl, sleep } = setup([json({ id: "1" }, 200, { "x-business-use-case-usage": usage })]);
    expect(await graph(TOKEN, "act_1/campaigns", { method: "POST", fetchImpl, sleep })).toEqual({ id: "1" });
    expect(sleep).toHaveBeenCalledWith(120_000);
  });

  it("the total wait within one call stays up to 4 min", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 99, estimated_time_to_regain_access: 30 }] });
    const { fetchImpl, sleep } = setup([err(17), err(17), err(17), json({ ok: 1 }, 200, { "x-business-use-case-usage": usage })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    const total = sleep.mock.calls.reduce((a, [ms]) => a + ms, 0);
    expect(total).toBeLessThanOrEqual(240_000);
    expect(sleep.mock.calls.every(([ms]) => ms <= 120_000)).toBe(true);
  });

  it("a request that does not respond in 90 s becomes temporary (writes do not retry)", async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const fetchImpl = vi.fn((_u: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>(() => {}); // hangs and ignores the signal
      }) as unknown as typeof fetch;
      const p = graph<never>(TOKEN, "act_1/campaigns", { method: "POST", fetchImpl, sleep: async () => {} }).catch((x) => x as MetaError);
      await vi.advanceTimersByTimeAsync(89_000);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      const e = await p;
      expect(e).toBeInstanceOf(MetaError);
      expect(e.kind).toBe("temporary");
      expect(signal?.aborted).toBe(true);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("rate limit: waits according to the usage headers of the error response", () => {
  const buc = (min: number) => ({ "x-business-use-case-usage": JSON.stringify({ "123": [{ call_count: 100, estimated_time_to_regain_access: min }] }) });

  it("actually waits estimated_time_to_regain_access before retrying (fake clock)", async () => {
    vi.useFakeTimers();
    try {
      const { fetchImpl, fetchSpy } = setup([json({ error: { message: "m", code: 80004 } }, 400, buc(1)), json({ ok: 1 })]);
      const p = graph(TOKEN, "act_1/insights", { fetchImpl });
      await vi.advanceTimersByTimeAsync(59_000);
      expect(fetchSpy).toHaveBeenCalledTimes(1); // the fixed backoff (2 s) would already have retried
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await p).toEqual({ ok: 1 });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["x-ad-account-usage with reset_time_duration (s)", 17, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 100, reset_time_duration: 30 }) }, 30_000],
    ["x-app-usage exceeded (no deadline: 60 s)", 4, { "x-app-usage": JSON.stringify({ call_count: 100 }) }, 60_000],
    ["a header shorter than the backoff keeps the backoff", 17, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 100, reset_time_duration: 1 }) }, 2_000],
  ])("%s", async (_n, code, headers, expected) => {
    const { fetchImpl, sleep } = setup([json({ error: { message: "m", code } }, 400, headers), json({ ok: 1 })]);
    expect(await graph(TOKEN, "me", { fetchImpl, sleep })).toEqual({ ok: 1 });
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([expected]);
  });

  it("a distant release (30 min) fails right away instead of holding the call or retrying before the deadline", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({ error: { message: "m", code: 80004 } }, 400, buc(30)), json({ ok: 1 })]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe("rate_limit");
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("a temporary error with high usage stays on the fixed backoff", async () => {
    const { fetchImpl, sleep } = setup([json({ error: { message: "m", code: 2 } }, 500, buc(5)), json({ ok: 1 })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2_000]);
  });
});

describe("graphPaged", () => {
  it("a list that stops at the page cap is marked as incomplete", async () => {
    const page = () => json({ data: [1], paging: { next: "https://graph.facebook.com/v27.0/x?after=A" } });
    const { fetchImpl, fetchSpy, sleep } = setup(Array.from({ length: 101 }, page));
    const r = await graphPaged<number>(TOKEN, "x", {}, { fetchImpl, sleep });
    expect(r).toHaveLength(100);
    expect(r.incomplete).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(100);
  });

  it("a list read to the end is not incomplete", async () => {
    const { fetchImpl, sleep } = setup([json({ data: [1] })]);
    expect((await graphPaged<number>(TOKEN, "x", {}, { fetchImpl, sleep })).incomplete).toBeUndefined();
  });

  it("follows paging.next and concatenates", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([
      json({ data: [1, 2], paging: { next: "https://graph.facebook.com/v27.0/x?after=A" } }),
      json({ data: [3] }),
    ]);
    const r = await graphPaged<number>(TOKEN, "x", { limit: 2 }, { fetchImpl, sleep });
    expect(r).toEqual([1, 2, 3]);
    expect(String(fetchSpy.mock.calls[1][0])).toContain("after=A");
  });
});

describe("write retry and responses", () => {
  const netFail = () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => { throw new Error("rede"); });
    return { fetchImpl: fetchSpy as unknown as typeof fetch, fetchSpy, sleep: vi.fn<(ms: number) => Promise<void>>(async () => {}) };
  };
  it("POST + network error: a single attempt, temporary", async () => {
    const s = netFail();
    const e = await graph<never>(TOKEN, "x", { method: "POST", ...s }).catch((x) => x as MetaError);
    expect(e.kind).toBe("temporary");
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("POST + 5xx does not retry", async () => {
    const s = setup([err(2, {}, 500), json({ ok: 1 })]);
    await expect(graph(TOKEN, "x", { method: "POST", ...s })).rejects.toMatchObject({ kind: "temporary" });
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("POST + code 17 retries", async () => {
    const s = setup([err(17), json({ id: "1" })]);
    expect(await graph(TOKEN, "x", { method: "POST", ...s })).toEqual({ id: "1" });
    expect(s.fetchSpy.mock.calls).toHaveLength(2);
  });
  it("GET + 5xx retries", async () => {
    const s = setup([err(2, {}, 500), json({ ok: 1 })]);
    expect(await graph(TOKEN, "x", s)).toEqual({ ok: 1 });
    expect(s.fetchSpy.mock.calls).toHaveLength(2);
  });
  it("2xx with an invalid body -> temporary", async () => {
    const s = setup([new Response("<html>", { status: 200 })]);
    await expect(graph(TOKEN, "x", { method: "POST", ...s })).rejects.toMatchObject({ kind: "temporary" });
  });
  it("graphPaged rejects next with another host, without leaking the URL", async () => {
    const s = setup([json({ data: [1], paging: { next: `https://evil.example/x?access_token=${TOKEN}` } })]);
    const e = (await graphPaged<number>(TOKEN, "x", {}, s).catch((x) => x)) as MetaError;
    expect(e).toBeInstanceOf(MetaError);
    expect(e.kind).toBe("unknown");
    expect(e.message).not.toContain("evil");
    expect(e.message).not.toContain(TOKEN);
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("DELETE + 204 without body -> {} with one call", async () => {
    const s = setup([new Response(null, { status: 204 })]);
    expect(await graph(TOKEN, "x", { method: "DELETE", ...s })).toEqual({});
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("GET + 200 html retries and then throws temporary", async () => {
    const s = setup([1, 2, 3, 4].map(() => new Response("<html>", { status: 200 })));
    await expect(graph(TOKEN, "x", s)).rejects.toMatchObject({ kind: "temporary" });
    expect(s.fetchSpy.mock.calls).toHaveLength(4);
  });
});
