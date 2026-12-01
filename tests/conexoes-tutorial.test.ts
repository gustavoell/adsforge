import { describe, expect, it } from "vitest";
import { textoErro } from "@/app/(app)/conexoes/erros";
import { PASSOS, pct, podeSeguir } from "@/app/(app)/conexoes/tutorial-passos";

describe("tutorial de conexão", () => {
  it("percentuais da referência por passo e ramo", () => {
    expect([0, 1].map((i) => pct(null, i))).toEqual([0, 13]);
    expect(PASSOS.system_user.map((_, i) => pct("system_user", i + 2))).toEqual([20, 29, 33, 41, 50, 58, 66, 74, 87]);
    expect(PASSOS.app.slice(0, 3).map((_, i) => pct("app", i + 2))).toEqual([20, 31, 43]);
  });
  it("só segue com todas as caixas marcadas", () => {
    const p = PASSOS.system_user[4]; // publicar: 2 caixas
    expect(podeSeguir(p, new Set(["publicar:0"]))).toBe(false);
    expect(podeSeguir(p, new Set(["publicar:0", "publicar:1"]))).toBe(true);
    expect(podeSeguir(PASSOS.system_user.at(-1), new Set())).toBe(true); // passo final não tem caixas
  });
  it("?erro= só aceita códigos conhecidos", () => {
    expect(textoErro("sync")).toMatch(/sincronização falhou/);
    expect(textoErro("Clique aqui e ganhe")).toBeUndefined();
    expect(textoErro("toString")).toBeUndefined();
  });
});
