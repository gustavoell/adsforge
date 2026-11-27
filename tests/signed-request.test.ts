import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as dataDeletion } from "@/app/api/meta/data-deletion/route";
import { POST as deauthorize } from "@/app/api/meta/deauthorize/route";
import { env } from "@/lib/env";
import { parseSignedRequest } from "@/lib/meta/signed-request";

// cliente admin falso: grava a cadeia de chamadas e responde como o Supabase (await no builder)
const db = vi.hoisted(() => {
  const ops: { table: string; op: string; args: unknown[] }[] = [];
  const from = (table: string) => {
    const b: Record<string, unknown> = { then: (ok: (r: unknown) => void) => ok({ data: [{ id: "c1" }], error: null }) };
    for (const op of ["update", "delete", "insert", "eq", "select"]) b[op] = (...args: unknown[]) => (ops.push({ table, op, args }), b);
    return b;
  };
  return { ops, from };
});
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({ from: db.from }) }));

const SECRET = "segredo-do-app";
const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
// monta como a Meta: base64url(HMAC-SHA256(payload, segredo)) + "." + payload
function sign(data: unknown, secret = SECRET, rawPayload?: string) {
  const payload = rawPayload ?? b64(JSON.stringify(data));
  return `${b64(createHmac("sha256", secret).update(payload).digest())}.${payload}`;
}
const ok = { algorithm: "HMAC-SHA256", issued_at: 1764000000, user_id: "1234567890" };

describe("parseSignedRequest", () => {
  it("assinatura válida devolve o payload", () => {
    expect(parseSignedRequest(sign(ok), SECRET)).toEqual(ok);
  });

  it("assinatura com outro segredo ou payload adulterado é recusada", () => {
    expect(parseSignedRequest(sign(ok, "outro-segredo"), SECRET)).toBeNull();
    const [sig] = sign(ok).split(".");
    expect(parseSignedRequest(`${sig}.${b64(JSON.stringify({ ...ok, user_id: "999" }))}`, SECRET)).toBeNull();
  });

  it("algoritmo diferente de HMAC-SHA256 é recusado, mesmo bem assinado", () => {
    expect(parseSignedRequest(sign({ ...ok, algorithm: "HMAC-SHA1" }), SECRET)).toBeNull();
    expect(parseSignedRequest(sign({ ...ok, algorithm: undefined }), SECRET)).toBeNull(); // JSON sem o campo
  });

  it("formato quebrado é recusado", () => {
    for (const s of ["", "abc", ".", "a.", ".b", "a.b.c", `${sign(ok)}.extra`]) expect(parseSignedRequest(s, SECRET)).toBeNull();
    expect(parseSignedRequest(sign(null, SECRET, b64("não é json")), SECRET)).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256" }), SECRET)).toBeNull(); // sem user_id
  });

  it("segredo vazio nunca valida", () => {
    expect(parseSignedRequest(sign(ok, ""), "")).toBeNull();
  });
});

describe("callbacks da Meta", () => {
  const form = (signed?: string) =>
    new Request("http://localhost:3000/api/meta", { method: "POST", body: new URLSearchParams(signed === undefined ? {} : { signed_request: signed }) });
  const valido = () => form(sign(ok, env.META_APP_SECRET));
  beforeEach(() => {
    db.ops.length = 0;
  });

  it("assinatura inválida, campo ausente ou corpo que não é formulário: 400 sem tocar no banco", async () => {
    for (const handler of [deauthorize, dataDeletion]) {
      expect((await handler(form(sign(ok, "outro-segredo")))).status).toBe(400);
      expect((await handler(form())).status).toBe(400);
      expect((await handler(new Request("http://localhost:3000/api/meta", { method: "POST", body: "{}" }))).status).toBe(400);
    }
    expect(db.ops).toEqual([]);
  });

  it("deauthorize marca só os perfis dessa pessoa como expirados e responde {}", async () => {
    const r = await deauthorize(valido());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({});
    expect(db.ops).toEqual([
      { table: "connections", op: "update", args: [{ status: "expired", last_error: "Acesso removido no Facebook" }] },
      { table: "connections", op: "eq", args: ["kind", "profile"] },
      { table: "connections", op: "eq", args: ["fb_user_id", "1234567890"] },
    ]);
  });

  it("data-deletion apaga só os perfis dessa pessoa, registra o código e devolve url + confirmation_code", async () => {
    const r = await dataDeletion(valido());
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.confirmation_code).toMatch(/^[0-9a-f]{16}$/);
    expect(body.url).toBe(`${env.APP_URL}/exclusao-de-dados?codigo=${body.confirmation_code}`);
    expect(db.ops.slice(0, 3)).toEqual([
      { table: "connections", op: "delete", args: [] },
      { table: "connections", op: "eq", args: ["kind", "profile"] },
      { table: "connections", op: "eq", args: ["fb_user_id", "1234567890"] },
    ]);
    const log = db.ops.find((o) => o.op === "insert");
    expect(log?.table).toBe("activity_log");
    expect(log?.args[0]).toMatchObject({ user_id: null, action: "meta.exclusao_dados", result: "ok", detail: { codigo: body.confirmation_code, perfis: 1 } });
  });
});
