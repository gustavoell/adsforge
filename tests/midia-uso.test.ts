import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => { throw new Error("sem banco no teste"); } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => { throw new Error("sem banco no teste"); } }));

const { contarUso, primeiroEnvio, envioEUso } = await import("@/app/(app)/midia/uso");

describe("contarUso", () => {
  it("conta um anúncio por linha, ids repetidos somam e null é ignorado", () => {
    expect(contarUso([{ cid: "a" }, { cid: "b" }, { cid: "a" }, { cid: null }, { cid: "a" }])).toEqual({ a: 3, b: 1 });
  });
  it("sem linhas: vazio", () => {
    expect(contarUso([])).toEqual({});
  });
});

describe("primeiroEnvio", () => {
  it("fica com a data mais antiga de cada mídia, em qualquer ordem", () => {
    expect(primeiroEnvio([
      { target_id: "a", created_at: "2026-11-29T18:31:49+00:00" },
      { target_id: "b", created_at: "2026-11-30T10:00:00+00:00" },
      { target_id: "a", created_at: "2026-11-20T08:00:00+00:00" },
      { target_id: "a", created_at: "2026-11-25T08:00:00+00:00" },
    ])).toEqual({ a: "2026-11-20T08:00:00+00:00", b: "2026-11-30T10:00:00+00:00" });
  });
});

describe("envioEUso", () => {
  it("sem ids não consulta o banco", async () => {
    await expect(envioEUso([])).resolves.toEqual({ envio: {}, uso: {} });
  });
});
