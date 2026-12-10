import { describe, expect, it } from "vitest";
import { canAct, canView } from "@/lib/auth/permissions";

const allowed = new Set(["a1"]);

describe("permissions", () => {
  it("owner acts on and views any account", () => {
    expect(canAct("dono", "x", new Set())).toBe(true);
    expect(canView("dono", "x", new Set())).toBe(true);
  });
  it("manager acts only on the granted account", () => {
    expect(canAct("gestor", "a1", allowed)).toBe(true);
    expect(canAct("gestor", "a2", allowed)).toBe(false);
    expect(canView("gestor", "a2", allowed)).toBe(false);
  });
  it("viewer sees the granted account and never acts", () => {
    expect(canView("visualizador", "a1", allowed)).toBe(true);
    expect(canAct("visualizador", "a1", allowed)).toBe(false);
    expect(canView("visualizador", "a2", allowed)).toBe(false);
  });
});
