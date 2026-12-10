import { beforeEach, describe, expect, it, vi } from "vitest";

// fake admin client: records what update/insert writes
const h = vi.hoisted(() => ({ written: [] as unknown[] }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u1", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`redirect:${url}`); } }));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => {
      const b: Record<string, unknown> = { single: async () => ({ data: { id: "p1" }, error: null }) };
      for (const op of ["update", "insert", "eq", "select"]) b[op] = (...a: unknown[]) => ((op === "update" || op === "insert") && h.written.push(a[0]), b);
      return b;
    },
  }),
}));

import { savePreset } from "@/app/(app)/presets/actions";

const save = (kind: string, name: string, data: unknown) => {
  const fd = new FormData();
  fd.set("id", "6f1c2f9e-3a5b-4c1d-8e2f-1a2b3c4d5e6f"); fd.set("kind", kind); fd.set("name", name); fd.set("data", JSON.stringify(data));
  return savePreset(fd).catch((e: Error) => e.message); // savePreset always ends in a redirect
};

describe("/presets: editing what the wizard saved", () => {
  beforeEach(() => { h.written.length = 0; });
  it("a text preset with a 120-char name and a scheme-less URL saves, with https://", async () => {
    expect(await save("text", "x".repeat(120), { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "www.loja.com", cta: "SHOP_NOW" })).toBe("redirect:/presets?aba=text");
    expect(h.written).toEqual([{ name: "x".repeat(120), data: { primaryTexts: ["t"], headlines: ["h"], descriptions: ["d"], url: "https://www.loja.com", cta: "SHOP_NOW" } }]);
  });
  it("naming stays capped at 80, like the name builder", async () => {
    expect(await save("naming", "x".repeat(81), { campaign: "C", adset: "", ad: "" })).toContain("erro=");
    expect(await save("naming", "x".repeat(80), { campaign: "C", adset: "", ad: "" })).toBe("redirect:/presets?aba=naming");
    expect(h.written).toHaveLength(1);
  });
});
