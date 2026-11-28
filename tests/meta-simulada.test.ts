import { describe, expect, it, vi } from "vitest";
import { comMetaSimulada, TOKEN_TESTE } from "../worker/meta-simulada";

describe("Meta simulada do worker", () => {
  it("só o token de teste recebe resposta simulada; os outros vão para a Meta", async () => {
    const real = vi.fn(async () => ({ id: "real" }));
    const g = comMetaSimulada(real as never, 0);
    expect(await g<{ id: string }>("token-real", "act_1/campaigns", { method: "POST" })).toEqual({ id: "real" });
    expect(real).toHaveBeenCalledTimes(1);
    const sim = await g<{ id: string }>(TOKEN_TESTE, "act_1/campaigns", { method: "POST" });
    expect(sim.id).toMatch(/^sim\d+/);
    expect(real).toHaveBeenCalledTimes(1);
  });

  it("imita imagem, busca por nome e vídeo pronto", async () => {
    const g = comMetaSimulada((async () => ({})) as never, 0);
    const img = await g<{ images: Record<string, { hash: string }> }>(TOKEN_TESTE, "act_1/adimages", { method: "POST" });
    expect(Object.values(img.images)[0].hash).toBeTruthy();
    expect(await g(TOKEN_TESTE, "act_1/ads", { params: {} })).toEqual({ data: [] });
    expect(await g<{ status: { video_status: string } }>(TOKEN_TESTE, "123")).toMatchObject({ status: { video_status: "ready" } });
  });
});
