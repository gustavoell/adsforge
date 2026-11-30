import { beforeEach, describe, expect, it, vi } from "vitest";

// cliente do Supabase falso: bulk_items responde no máximo 1000 linhas por vez, como o PostgREST, e sem a 0012 recusa as colunas novas
const banco = vi.hoisted(() => ({ com0012: false, itens: [] as Record<string, unknown>[], selects: [] as string[] }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let cols = "", de = 0, ate = Infinity;
      const filtros: ((r: Record<string, unknown>) => boolean)[] = [];
      const b = {
        select: (c: string) => { cols = c; if (tabela === "bulk_items") banco.selects.push(c); return b; },
        eq: (c: string, v: unknown) => { filtros.push((r) => r[c] === v); return b; },
        in: (c: string, v: unknown[]) => { filtros.push((r) => v.includes(r[c])); return b; },
        order: () => b,
        range: (a: number, z: number) => { de = a; ate = z; return b; },
        overrideTypes: () => b,
        then: (ok: (r: unknown) => void) => {
          if (tabela !== "bulk_items") return ok({ data: [], error: null });
          if (!banco.com0012 && cols.includes("error_code")) return ok({ data: null, error: { code: "42703", message: "column bulk_items.error_code does not exist" } });
          const linhas = banco.itens.filter((r) => filtros.every((f) => f(r)));
          return ok({ data: linhas.slice(de, Math.min(ate + 1, de + 1000)), error: null });
        },
      };
      return b;
    },
  }),
}));

const J = "00000000-0000-4000-8000-000000000001";
const item = (n: number, status: string) => ({
  id: `i${n}`, job_id: J, seq: n, level: "ad", name: `anúncio ${n}`, status, error: status === "failed" ? "Ruim" : null, error_kind: null,
  ad_account_id: "A1", parent_id: null, fb_id: null, started_at: null, attempts: 0,
});
// módulo novo a cada teste: o atalho "banco sem a 0012" vale até o servidor reiniciar
async function carregar() {
  vi.resetModules();
  return import("@/app/(app)/fila/actions");
}

describe("itens da fila em páginas", () => {
  // 2500 itens; as falhas ficam depois do item 1000, onde o corte antigo as escondia
  beforeEach(() => {
    banco.itens = Array.from({ length: 2500 }, (_, n) => item(n, n >= 2400 ? "failed" : "done"));
    banco.selects = [];
  });

  it("itensDoLote lê o lote inteiro; sem a 0012 tenta as colunas novas uma vez só", async () => {
    banco.com0012 = false;
    const { itensDoLote } = await carregar();
    const r = await itensDoLote(J);
    if (!r.ok) throw new Error(r.error);
    expect(r.items).toHaveLength(2500);
    expect(r.items.filter((i) => i.status === "failed")).toHaveLength(100);
    expect(banco.selects.filter((c) => c.includes("error_code"))).toHaveLength(1);
    banco.selects = [];
    expect((await itensDoLote(J)).ok).toBe(true);
    expect(banco.selects).toHaveLength(3); // 3 páginas, nenhuma com as colunas da 0012
    expect(banco.selects.some((c) => c.includes("error_code"))).toBe(false);
  });

  it("com a 0012 o detalhe do erro vem junto, na mesma leitura", async () => {
    banco.com0012 = true;
    Object.assign(banco.itens[2499], { error_code: 100, error_subcode: 33, error_raw: "Invalid parameter" });
    const { itensDoLote } = await carregar();
    const r = await itensDoLote(J);
    if (!r.ok) throw new Error(r.error);
    expect(r.items[2499]).toMatchObject({ code: 100, subcode: 33, raw: "Invalid parameter" });
    expect(banco.selects).toHaveLength(3);
  });

  it("itensParaExportar pagina e, com soFalhas, traz só as falhas", async () => {
    banco.com0012 = true;
    const { itensParaExportar } = await carregar();
    const todos = await itensParaExportar([J]);
    if (!todos.ok) throw new Error(todos.error);
    expect(todos.items).toHaveLength(2500);
    const falhas = await itensParaExportar([J], true);
    if (!falhas.ok) throw new Error(falhas.error);
    expect(falhas.items.map((i) => i.status)).toEqual(Array(100).fill("failed"));
  });
});
