import { describe, expect, it } from "vitest";
import { checarServico } from "@/app/api/status/checar";

const resp = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;
const caiu = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;

describe("checarServico", () => {
  it("banco ok e Meta respondendo (mesmo 400 sem token) = operacional", async () => {
    const s = await checarServico(async () => true, resp(400));
    expect(s).toMatchObject({ banco: true, meta: true, nivel: "ok", texto: "Todos os sistemas operacionais" });
  });
  it("Meta com 5xx ou sem rede = parcial; banco caído também", async () => {
    expect(await checarServico(async () => true, resp(503))).toMatchObject({ meta: false, nivel: "parcial", texto: "Instabilidade na API da Meta" });
    expect(await checarServico(async () => { throw new Error("x"); }, resp(200))).toMatchObject({ banco: false, nivel: "parcial", texto: "Instabilidade no banco de dados" });
    expect(await checarServico(async () => false, caiu)).toMatchObject({ nivel: "fora" });
  });
});
