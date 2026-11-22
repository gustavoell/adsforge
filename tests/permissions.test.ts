import { describe, expect, it } from "vitest";
import { canAct, canView } from "@/lib/auth/permissions";

const allowed = new Set(["a1"]);

describe("permissões", () => {
  it("dono age e vê qualquer conta", () => {
    expect(canAct("dono", "x", new Set())).toBe(true);
    expect(canView("dono", "x", new Set())).toBe(true);
  });
  it("gestor só age na conta liberada", () => {
    expect(canAct("gestor", "a1", allowed)).toBe(true);
    expect(canAct("gestor", "a2", allowed)).toBe(false);
    expect(canView("gestor", "a2", allowed)).toBe(false);
  });
  it("visualizador vê a liberada e nunca age", () => {
    expect(canView("visualizador", "a1", allowed)).toBe(true);
    expect(canAct("visualizador", "a1", allowed)).toBe(false);
    expect(canView("visualizador", "a2", allowed)).toBe(false);
  });
});
