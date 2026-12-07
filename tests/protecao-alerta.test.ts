import { describe, expect, it, vi } from "vitest";
import { handleAlertOptions, handleCloneAlert } from "@/app/api/protecao/alerta/handler";

const TOKEN = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

function req(body: string, contentType = "text/plain", extraHeaders: Record<string, string> = {}) {
  return new Request("https://adsforge.example.com/api/protecao/alerta", {
    method: "POST",
    headers: { "content-type": contentType, ...extraHeaders },
    body,
  });
}

describe("POST/OPTIONS /api/protecao/alerta", () => {
  it("OPTIONS retorna 204 com cabeçalhos CORS", () => {
    const res = handleAlertOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("aceita beacon text/plain válido, sanitiza URL e retorna 204 sem vazar existência do token", async () => {
    const record = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const r1 = await handleCloneAlert(
      req(JSON.stringify({ token: TOKEN, host: "Clonador.NET", url: "https://clonador.net/oferta", kind: "clone" })),
      record,
    );
    expect(r1.status).toBe(204);
    expect(record).toHaveBeenNthCalledWith(1, {
      token: TOKEN,
      host: "clonador.net",
      url: "https://clonador.net/oferta",
      kind: "clone",
    });

    // URL javascript: vira null; retorno false do banco continua 204 (anti-enumeração)
    const r2 = await handleCloneAlert(
      req(JSON.stringify({ token: TOKEN, host: "spy.example.com", url: "javascript:alert(1)", kind: "spy" }), "application/json"),
      record,
    );
    expect(r2.status).toBe(204);
    expect(record).toHaveBeenNthCalledWith(2, {
      token: TOKEN,
      host: "spy.example.com",
      url: null,
      kind: "spy",
    });
  });

  it("rejeita JSON inválido, hosts degenerados, payload fora do schema e corpo acima de 4096 bytes (inclusive chunked)", async () => {
    const record = vi.fn();
    expect((await handleCloneAlert(req("{quebrado"), record)).status).toBe(400);
    expect(
      (await handleCloneAlert(req(JSON.stringify({ token: "curto", host: "a.com", kind: "clone" })), record)).status,
    ).toBe(400);
    expect(
      (await handleCloneAlert(req(JSON.stringify({ token: TOKEN, host: "bad host!", kind: "clone" })), record)).status,
    ).toBe(400);
    expect(
      (await handleCloneAlert(req(JSON.stringify({ token: TOKEN, host: "...", kind: "clone" })), record)).status,
    ).toBe(400);
    expect(
      (await handleCloneAlert(req(JSON.stringify({ token: TOKEN, host: "a..b", kind: "clone" })), record)).status,
    ).toBe(400);
    expect(
      (await handleCloneAlert(req(JSON.stringify({ token: TOKEN, host: "a.com", kind: "outro" })), record)).status,
    ).toBe(400);
    expect((await handleCloneAlert(req("x".repeat(5000)), record)).status).toBe(413);
    expect(
      (await handleCloneAlert(req("{}", "application/json", { "content-length": "9999" }), record)).status,
    ).toBe(413);

    // Stream chunked sem Content-Length: aborta assim que ultrapassa MAX_ALERT_BODY_BYTES
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls++;
        controller.enqueue(new Uint8Array(2048).fill(97));
      },
    });
    const chunkedReq = new Request("https://adsforge.example.com/api/protecao/alerta", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect((await handleCloneAlert(chunkedReq, record)).status).toBe(413);
    expect(pulls).toBeLessThanOrEqual(4);

    // Ponto final no host é normalizado antes de chamar record
    const okRecord = vi.fn().mockResolvedValue(false);
    expect(
      (await handleCloneAlert(req(JSON.stringify({ token: TOKEN, host: "Meusite.com.br.", kind: "clone" })), okRecord)).status,
    ).toBe(204);
    expect(okRecord).toHaveBeenCalledWith({ token: TOKEN, host: "meusite.com.br", url: null, kind: "clone" });

    expect(record).not.toHaveBeenCalled();
  });

  it("retorna 500 se o registro no banco lançar erro", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const record = vi.fn().mockRejectedValue(new Error("db offline"));
    const res = await handleCloneAlert(
      req(JSON.stringify({ token: TOKEN, host: "clonador.net", kind: "clone" })),
      record,
    );
    expect(res.status).toBe(500);
    errSpy.mockRestore();
  });
});
