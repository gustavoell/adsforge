import { beforeEach, describe, expect, it, vi } from "vitest";

// fake database: a job of user U1; records what the update wrote
const db = vi.hoisted(() => ({ role: "dono", job: null as Record<string, unknown> | null, written: [] as unknown[], updateError: false }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: db.role, allowedAccountIds: new Set() }) }));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ admin: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      let patch: Record<string, unknown> | null = null;
      const b = {
        select: () => b,
        eq: () => b,
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        maybeSingle: async () => ({ data: db.job, error: null }),
        then: (ok: (r: unknown) => void) => {
          if (db.updateError) return ok({ data: null, error: { message: "check violation" } });
          db.written.push(patch);
          return ok({ data: [{ id: db.job?.id }], error: null });
        },
      };
      return b;
    },
  }),
}));

const { saveNote } = await import("@/app/(app)/fila/actions");
const J = "00000000-0000-4000-8000-000000000001";

describe("saveNote", () => {
  beforeEach(() => {
    db.role = "dono";
    db.job = { id: J, status: "done", created_by: "U1", publishing_at: null, deleted_at: null };
    db.written = [];
    db.updateError = false;
  });

  it("saves the note without surrounding spaces", async () => {
    expect(await saveNote(J, "  Teste A  ")).toEqual({ ok: true });
    expect(db.written).toEqual([{ internal_note: "Teste A" }]);
  });

  it("empty or null text removes the note", async () => {
    expect((await saveNote(J, "   ")).ok).toBe(true);
    expect((await saveNote(J, null)).ok).toBe(true);
    expect(db.written).toEqual([{ internal_note: null }, { internal_note: null }]);
  });

  it("rejects more than 280 characters without saving", async () => {
    expect((await saveNote(J, "x".repeat(280))).ok).toBe(true);
    const r = await saveNote(J, "x".repeat(281));
    expect(r.ok).toBe(false);
    expect(db.written).toHaveLength(1);
  });

  it("viewer, manager who did not create it and a job in the trash are rejected", async () => {
    db.role = "visualizador";
    expect((await saveNote(J, "a")).ok).toBe(false);
    db.role = "gestor";
    db.job = { ...db.job!, created_by: "OUTRO" };
    expect((await saveNote(J, "a")).ok).toBe(false);
    db.role = "dono";
    db.job = { ...db.job!, deleted_at: "2026-12-01T00:00:00Z" };
    expect(await saveNote(J, "a")).toEqual({ ok: false, error: "Este lote está na lixeira. Restaure-o para continuar." });
    expect(db.written).toHaveLength(0);
  });

  it("database error becomes the reference message", async () => {
    db.updateError = true;
    expect(await saveNote(J, "a")).toEqual({ ok: false, error: "Não foi possível salvar a nota interna" });
  });
});
