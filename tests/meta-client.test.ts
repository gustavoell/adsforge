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
  it("versão", () => expect(META_API_VERSION).toBe("v27.0"));

  it("GET manda params na query com access_token", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({ ok: 1 })]);
    const r = await graph<{ ok: number }>(TOKEN, "me", { params: { fields: "id" }, fetchImpl, sleep });
    expect(r.ok).toBe(1);
    const url = String(fetchSpy.mock.calls[0][0]);
    expect(url).toContain("https://graph.facebook.com/v27.0/me?");
    expect(url).toContain("fields=id");
    expect(url).toContain(`access_token=${TOKEN}`);
  });

  it("appsecret_proof é o HMAC-SHA256 do token (e some com appSecret null)", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({}), json({})]);
    await graph(TOKEN, "me", { fetchImpl, sleep, appSecret: "segredo" });
    await graph(TOKEN, "oauth/access_token", { fetchImpl, sleep, appSecret: null });
    const proof = createHmac("sha256", "segredo").update(TOKEN).digest("hex");
    expect(String(fetchSpy.mock.calls[0][0])).toContain(`appsecret_proof=${proof}`);
    expect(String(fetchSpy.mock.calls[1][0])).not.toContain("appsecret_proof");
  });

  it("POST manda form com token e JSON em objetos", async () => {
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

  it("190 -> auth, sem token na mensagem, userMessage de error_user_msg", async () => {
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

  it.each([4, 17, 32, 613, 80004])("código %i repete 3 vezes e vira rate_limit", async (code) => {
    const { fetchImpl, fetchSpy, sleep } = setup([err(code), err(code), err(code), err(code)]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe("rate_limit");
    expect(fetchSpy.mock.calls).toHaveLength(4);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 4000, 8000]);
  });

  it("recupera depois de erro temporário", async () => {
    const { fetchImpl, sleep } = setup([err(2, {}, 500), json({ ok: 1 })]);
    expect(await graph(TOKEN, "me", { fetchImpl, sleep })).toEqual({ ok: 1 });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("erro de rede -> temporary sem token", async () => {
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
  ])("código %i -> %s", async (code, kind) => {
    const { fetchImpl, sleep } = setup([err(code)]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe(kind);
  });

  it("userMessage genérico quando não há mensagem", async () => {
    const { fetchImpl, sleep } = setup([json({}, 400)]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.userMessage).toBe("Erro ao falar com a Meta.");
  });

  it("x-business-use-case-usage com call_count 80 dorme antes de devolver", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 80, total_cputime: 1, total_time: 1, estimated_time_to_regain_access: 0 }] });
    const { fetchImpl, sleep } = setup([json({ ok: 1 }, 200, { "x-business-use-case-usage": usage })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    expect(sleep).toHaveBeenCalledWith(60_000);
  });

  it("usa estimated_time_to_regain_access em minutos", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 90, estimated_time_to_regain_access: 2 }] });
    const { fetchImpl, sleep } = setup([json({ ok: 1 }, 200, { "x-business-use-case-usage": usage })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    expect(sleep).toHaveBeenCalledWith(120_000);
  });

  it("x-ad-account-usage alto dorme; baixo não", async () => {
    const hi = setup([json({}, 200, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 80 }) })]);
    await graph(TOKEN, "me", hi);
    expect(hi.sleep).toHaveBeenCalledWith(60_000);
    const lo = setup([json({}, 200, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 10 }) })]);
    await graph(TOKEN, "me", lo);
    expect(lo.sleep).not.toHaveBeenCalled();
  });

  it("x-ad-account-usage usa reset_time_duration (segundos) quando vem", async () => {
    const s = setup([json({}, 200, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 95, reset_time_duration: 45 }) })]);
    await graph(TOKEN, "me", s);
    expect(s.sleep).toHaveBeenCalledWith(45_000);
  });

  it("x-app-usage alto (limite do app) também dorme", async () => {
    const s = setup([json({}, 200, { "x-app-usage": JSON.stringify({ call_count: 10, total_cputime: 80, total_time: 5 }) })]);
    await graph(TOKEN, "me", s);
    expect(s.sleep).toHaveBeenCalledWith(60_000);
    const lo = setup([json({}, 200, { "x-app-usage": JSON.stringify({ call_count: 10, total_cputime: 20, total_time: 5 }) })]);
    await graph(TOKEN, "me", lo);
    expect(lo.sleep).not.toHaveBeenCalled();
  });
});

describe("limites de tempo", () => {
  it("throttle longo (30 min) dorme no máximo 120 s", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 99, estimated_time_to_regain_access: 30 }] });
    const { fetchImpl, sleep } = setup([json({ id: "1" }, 200, { "x-business-use-case-usage": usage })]);
    expect(await graph(TOKEN, "act_1/campaigns", { method: "POST", fetchImpl, sleep })).toEqual({ id: "1" });
    expect(sleep).toHaveBeenCalledWith(120_000);
  });

  it("soma das esperas numa chamada fica em até 4 min", async () => {
    const usage = JSON.stringify({ "123": [{ call_count: 99, estimated_time_to_regain_access: 30 }] });
    const { fetchImpl, sleep } = setup([err(17), err(17), err(17), json({ ok: 1 }, 200, { "x-business-use-case-usage": usage })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    const total = sleep.mock.calls.reduce((a, [ms]) => a + ms, 0);
    expect(total).toBeLessThanOrEqual(240_000);
    expect(sleep.mock.calls.every(([ms]) => ms <= 120_000)).toBe(true);
  });

  it("requisição que não responde em 90 s vira temporary (escrita não repete)", async () => {
    vi.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      const fetchImpl = vi.fn((_u: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined;
        return new Promise<Response>(() => {}); // pendura e ignora o signal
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

describe("rate limit: espera pelos cabeçalhos de uso da resposta de erro", () => {
  const buc = (min: number) => ({ "x-business-use-case-usage": JSON.stringify({ "123": [{ call_count: 100, estimated_time_to_regain_access: min }] }) });

  it("espera de verdade o estimated_time_to_regain_access antes de repetir (relógio falso)", async () => {
    vi.useFakeTimers();
    try {
      const { fetchImpl, fetchSpy } = setup([json({ error: { message: "m", code: 80004 } }, 400, buc(1)), json({ ok: 1 })]);
      const p = graph(TOKEN, "act_1/insights", { fetchImpl });
      await vi.advanceTimersByTimeAsync(59_000);
      expect(fetchSpy).toHaveBeenCalledTimes(1); // o recuo fixo (2 s) já teria repetido
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await p).toEqual({ ok: 1 });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["x-ad-account-usage com reset_time_duration (s)", 17, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 100, reset_time_duration: 30 }) }, 30_000],
    ["x-app-usage estourado (sem prazo: 60 s)", 4, { "x-app-usage": JSON.stringify({ call_count: 100 }) }, 60_000],
    ["cabeçalho menor que o recuo fica com o recuo", 17, { "x-ad-account-usage": JSON.stringify({ acc_id_util_pct: 100, reset_time_duration: 1 }) }, 2_000],
  ])("%s", async (_n, code, headers, esperado) => {
    const { fetchImpl, sleep } = setup([json({ error: { message: "m", code } }, 400, headers), json({ ok: 1 })]);
    expect(await graph(TOKEN, "me", { fetchImpl, sleep })).toEqual({ ok: 1 });
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([esperado]);
  });

  it("liberação distante (30 min) falha na hora em vez de prender a chamada ou repetir antes do prazo", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([json({ error: { message: "m", code: 80004 } }, 400, buc(30)), json({ ok: 1 })]);
    const e = await graph<never>(TOKEN, "me", { fetchImpl, sleep }).catch((x) => x as MetaError);
    expect(e.kind).toBe("rate_limit");
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("erro temporário com uso alto continua no recuo fixo", async () => {
    const { fetchImpl, sleep } = setup([json({ error: { message: "m", code: 2 } }, 500, buc(5)), json({ ok: 1 })]);
    await graph(TOKEN, "me", { fetchImpl, sleep });
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2_000]);
  });
});

describe("graphPaged", () => {
  it("lista que para no teto de páginas sai marcada como incompleta", async () => {
    const pagina = () => json({ data: [1], paging: { next: "https://graph.facebook.com/v27.0/x?after=A" } });
    const { fetchImpl, fetchSpy, sleep } = setup(Array.from({ length: 101 }, pagina));
    const r = await graphPaged<number>(TOKEN, "x", {}, { fetchImpl, sleep });
    expect(r).toHaveLength(100);
    expect(r.incompleto).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(100);
  });

  it("lista lida até o fim não é incompleta", async () => {
    const { fetchImpl, sleep } = setup([json({ data: [1] })]);
    expect((await graphPaged<number>(TOKEN, "x", {}, { fetchImpl, sleep })).incompleto).toBeUndefined();
  });

  it("segue paging.next e concatena", async () => {
    const { fetchImpl, fetchSpy, sleep } = setup([
      json({ data: [1, 2], paging: { next: "https://graph.facebook.com/v27.0/x?after=A" } }),
      json({ data: [3] }),
    ]);
    const r = await graphPaged<number>(TOKEN, "x", { limit: 2 }, { fetchImpl, sleep });
    expect(r).toEqual([1, 2, 3]);
    expect(String(fetchSpy.mock.calls[1][0])).toContain("after=A");
  });
});

describe("retry de escrita e respostas", () => {
  const netFail = () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => { throw new Error("rede"); });
    return { fetchImpl: fetchSpy as unknown as typeof fetch, fetchSpy, sleep: vi.fn<(ms: number) => Promise<void>>(async () => {}) };
  };
  it("POST + erro de rede: uma tentativa só, temporary", async () => {
    const s = netFail();
    const e = await graph<never>(TOKEN, "x", { method: "POST", ...s }).catch((x) => x as MetaError);
    expect(e.kind).toBe("temporary");
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("POST + 5xx não repete", async () => {
    const s = setup([err(2, {}, 500), json({ ok: 1 })]);
    await expect(graph(TOKEN, "x", { method: "POST", ...s })).rejects.toMatchObject({ kind: "temporary" });
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("POST + código 17 repete", async () => {
    const s = setup([err(17), json({ id: "1" })]);
    expect(await graph(TOKEN, "x", { method: "POST", ...s })).toEqual({ id: "1" });
    expect(s.fetchSpy.mock.calls).toHaveLength(2);
  });
  it("GET + 5xx repete", async () => {
    const s = setup([err(2, {}, 500), json({ ok: 1 })]);
    expect(await graph(TOKEN, "x", s)).toEqual({ ok: 1 });
    expect(s.fetchSpy.mock.calls).toHaveLength(2);
  });
  it("2xx com corpo inválido -> temporary", async () => {
    const s = setup([new Response("<html>", { status: 200 })]);
    await expect(graph(TOKEN, "x", { method: "POST", ...s })).rejects.toMatchObject({ kind: "temporary" });
  });
  it("graphPaged recusa next com outro host, sem vazar URL", async () => {
    const s = setup([json({ data: [1], paging: { next: `https://evil.example/x?access_token=${TOKEN}` } })]);
    const e = (await graphPaged<number>(TOKEN, "x", {}, s).catch((x) => x)) as MetaError;
    expect(e).toBeInstanceOf(MetaError);
    expect(e.kind).toBe("unknown");
    expect(e.message).not.toContain("evil");
    expect(e.message).not.toContain(TOKEN);
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("DELETE + 204 sem corpo -> {} com uma chamada", async () => {
    const s = setup([new Response(null, { status: 204 })]);
    expect(await graph(TOKEN, "x", { method: "DELETE", ...s })).toEqual({});
    expect(s.fetchSpy.mock.calls).toHaveLength(1);
  });
  it("GET + 200 html repete e depois lança temporary", async () => {
    const s = setup([1, 2, 3, 4].map(() => new Response("<html>", { status: 200 })));
    await expect(graph(TOKEN, "x", s)).rejects.toMatchObject({ kind: "temporary" });
    expect(s.fetchSpy.mock.calls).toHaveLength(4);
  });
});
