import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

// PostgREST falso com a tabela bulk_items em memória; sem a 0012, update com as colunas novas é recusado inteiro, como no Supabase
const NOVAS = ["error_code", "error_subcode", "error_user_title", "error_user_msg", "error_raw"];
const banco = vi.hoisted(() => ({ recusa: null as string | null, rows: [] as Record<string, unknown>[], updates: [] as Record<string, unknown>[] }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => {
      let patch: Record<string, unknown> = {};
      const filtros: ((r: Record<string, unknown>) => boolean)[] = [];
      const b = {
        update: (p: Record<string, unknown>) => { patch = p; banco.updates.push(p); return b; },
        eq: (c: string, v: unknown) => { filtros.push((r) => r[c] === v); return b; },
        in: (c: string, v: unknown[]) => { filtros.push((r) => v.includes(r[c])); return b; },
        select: () => b,
        then: (ok: (r: unknown) => void) => {
          const nova = Object.keys(patch).find((k) => NOVAS.includes(k));
          if (nova && banco.recusa) return ok({ data: null, error: { code: banco.recusa, message: `Could not find the '${nova}' column of 'bulk_items' in the schema cache` } });
          const hit = banco.rows.filter((r) => filtros.every((f) => f(r)));
          hit.forEach((r) => Object.assign(r, patch));
          return ok({ data: hit.map((r) => ({ id: r.id, job_id: r.job_id })), error: null });
        },
      };
      return b;
    },
  }),
}));

// módulo novo a cada teste: o atalho "banco sem a 0012" vale até o processo reiniciar
async function carregar() {
  vi.resetModules();
  const m = await import("../worker/db");
  return { db: m.supabaseWorkerDb(), detalheDoErro: m.detalheDoErro };
}
const meta = new MetaError("x", 100, "invalid", "Orçamento baixo demais", 1487390, "Orçamento", "Invalid parameter");

describe("supabaseWorkerDb e a migração 0012", () => {
  beforeEach(() => {
    banco.rows = [{ id: "i1", job_id: "J1", claim_token: "t1", status: "running", parent_id: null }, { id: "i2", job_id: "J1", claim_token: null, status: "pending", parent_id: "i1" }];
    banco.updates = [];
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it.each(["PGRST204", "42703"])("banco sem a 0012 (%s): a falha é gravada sem o detalhe e as próximas escritas já vão sem ele", async (codigo) => {
    banco.recusa = codigo;
    const { db, detalheDoErro } = await carregar();
    expect(await db.updateItem("i1", "t1", { status: "failed", error: "Orçamento baixo demais", error_kind: "outro", ...detalheDoErro(meta) })).toBe(true);
    expect(banco.rows[0]).toMatchObject({ status: "failed", error: "Orçamento baixo demais", error_kind: "outro" });
    expect(banco.updates).toHaveLength(2); // a 1ª foi recusada
    await db.failDescendants("i1", "Item pai falhou", "cascata");
    expect(banco.rows[1]).toMatchObject({ status: "failed", error: "Item pai falhou", error_kind: "cascata" });
    expect(banco.updates).toHaveLength(4); // filhos de i1 e de i2, sem tentar as colunas de novo
    expect(banco.updates.slice(1).some((p) => NOVAS.some((k) => k in p))).toBe(false);
  });

  it("banco com a 0012 grava o detalhe numa escrita só; erro de outro tipo sobe e não liga o atalho", async () => {
    banco.recusa = "23514";
    const { db, detalheDoErro } = await carregar();
    await expect(db.updateItem("i1", "t1", { status: "failed", error: "x", ...detalheDoErro(meta) })).rejects.toThrow();
    banco.recusa = null;
    banco.updates = [];
    await db.updateItem("i1", "t1", { status: "failed", error: "Orçamento baixo demais", ...detalheDoErro(meta) });
    expect(banco.updates).toHaveLength(1);
    expect(banco.rows[0]).toMatchObject({ error_code: 100, error_subcode: 1487390, error_user_title: "Orçamento", error_user_msg: "Orçamento baixo demais", error_raw: "Invalid parameter" });
    await db.failDescendants("i1", "Item pai falhou", "cascata");
    expect(banco.rows[1]).toMatchObject({ status: "failed", error_code: null, error_raw: null });
  });
});
