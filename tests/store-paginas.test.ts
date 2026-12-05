import { describe, expect, it, vi } from "vitest";

// banco falso sem a migração 0020: upsert com category falha como o PostgREST (PGRST204)
const banco = vi.hoisted(() => ({ tentativas: [] as Record<string, unknown>[][], temCategoria: false }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  admin: () => ({
    from: () => ({
      upsert: async (rows: Record<string, unknown>[]) => {
        banco.tentativas.push(rows);
        const comCategoria = rows.some((r) => "category" in r);
        return comCategoria && !banco.temCategoria ? { data: null, error: { code: "PGRST204", message: "Could not find the 'category' column" } } : { data: null, error: null };
      },
    }),
  }),
}));

const { supabaseStore } = await import("@/lib/meta/store");
const pag = { fb_page_id: "1", name: "Loja", picture_url: null, ig_account_id: null, ig_username: null, can_advertise: true, category: "Shopping & Retail" };

describe("savePages sem a migração 0020", () => {
  it("coluna inexistente: repete sem category e não tenta de novo nas próximas", async () => {
    const db = supabaseStore();
    await db.savePages("c1", [pag]);
    expect(banco.tentativas.map((t) => "category" in t[0])).toEqual([true, false]);
    expect(banco.tentativas[1][0]).toMatchObject({ fb_page_id: "1", connection_id: "c1" });
    await db.savePages("c1", [pag]);
    expect(banco.tentativas.map((t) => "category" in t[0])).toEqual([true, false, false]);
  });
});
