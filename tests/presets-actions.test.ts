import { beforeEach, describe, expect, it, vi } from "vitest";

// cliente admin falso: guarda o que o update/insert grava
const h = vi.hoisted(() => ({ gravados: [] as unknown[] }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u1", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`redirect:${url}`); } }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => {
      const b: Record<string, unknown> = { single: async () => ({ data: { id: "p1" }, error: null }) };
      for (const op of ["update", "insert", "eq", "select"]) b[op] = (...a: unknown[]) => ((op === "update" || op === "insert") && h.gravados.push(a[0]), b);
      return b;
    },
  }),
}));

import { salvarPreset } from "@/app/(app)/presets/actions";

const salvar = (kind: string, name: string, data: unknown) => {
  const fd = new FormData();
  fd.set("id", "6f1c2f9e-3a5b-4c1d-8e2f-1a2b3c4d5e6f"); fd.set("kind", kind); fd.set("name", name); fd.set("data", JSON.stringify(data));
  return salvarPreset(fd).catch((e: Error) => e.message); // fim() sempre redireciona
};

describe("/presets: editar o que o assistente salvou", () => {
  beforeEach(() => { h.gravados.length = 0; });
  it("texto com nome de 120 e URL sem esquema salva, com https://", async () => {
    expect(await salvar("text", "x".repeat(120), { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "www.loja.com", cta: "SHOP_NOW" })).toBe("redirect:/presets?aba=text");
    expect(h.gravados).toEqual([{ name: "x".repeat(120), data: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://www.loja.com", cta: "SHOP_NOW" } }]);
  });
  it("nomenclatura continua em 80, como o construtor de nomes", async () => {
    expect(await salvar("naming", "x".repeat(81), { campaign: "C", adset: "", ad: "" })).toContain("erro=");
    expect(await salvar("naming", "x".repeat(80), { campaign: "C", adset: "", ad: "" })).toBe("redirect:/presets?aba=naming");
    expect(h.gravados).toHaveLength(1);
  });
});
