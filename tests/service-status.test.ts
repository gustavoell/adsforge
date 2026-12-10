import { describe, expect, it } from "vitest";
import { checkService } from "@/app/api/status/check";

const resp = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
const networkDown = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;

describe("checkService", () => {
  it("database ok and Meta responding (even 400 without a token) = operational", async () => {
    const s = await checkService(async () => true, resp(400));
    expect(s).toMatchObject({ banco: true, meta: true, nivel: "ok", texto: "Todos os sistemas operacionais" });
  });
  it("Meta with 5xx or no network = partial; database down too", async () => {
    expect(await checkService(async () => true, resp(503))).toMatchObject({ meta: false, nivel: "parcial", texto: "Instabilidade na API da Meta" });
    expect(await checkService(async () => { throw new Error("x"); }, resp(200))).toMatchObject({ banco: false, nivel: "parcial", texto: "Instabilidade no banco de dados" });
    expect(await checkService(async () => false, networkDown)).toMatchObject({ nivel: "fora" });
  });
});
