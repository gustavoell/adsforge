import { describe, expect, it, vi } from "vitest";
import { withSimulatedMeta, TEST_TOKEN } from "../worker/simulated-meta";

describe("worker simulated Meta", () => {
  it("only the test token gets a simulated response; the others go to Meta", async () => {
    const real = vi.fn(async () => ({ id: "real" }));
    const g = withSimulatedMeta(real as never, 0);
    expect(await g<{ id: string }>("token-real", "act_1/campaigns", { method: "POST" })).toEqual({ id: "real" });
    expect(real).toHaveBeenCalledTimes(1);
    const sim = await g<{ id: string }>(TEST_TOKEN, "act_1/campaigns", { method: "POST" });
    expect(sim.id).toMatch(/^sim\d+/);
    expect(real).toHaveBeenCalledTimes(1);
  });

  it("mimics image, name search and ready video", async () => {
    const g = withSimulatedMeta((async () => ({})) as never, 0);
    const img = await g<{ images: Record<string, { hash: string }> }>(TEST_TOKEN, "act_1/adimages", { method: "POST" });
    expect(Object.values(img.images)[0].hash).toBeTruthy();
    expect(await g(TEST_TOKEN, "act_1/ads", { params: {} })).toEqual({ data: [] });
    expect(await g<{ status: { video_status: string } }>(TEST_TOKEN, "123")).toMatchObject({ status: { video_status: "ready" } });
  });
});
