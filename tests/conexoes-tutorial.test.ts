import { describe, expect, it } from "vitest";
import { textoErro } from "@/app/(app)/conexoes/erros";
import { OBRIGATORIAS, PASSOS, PERMISSOES, partes, passoValido, pct, podeSeguir } from "@/app/(app)/conexoes/tutorial-passos";
import { PERMISSOES_OBRIGATORIAS } from "@/lib/meta/erros";

describe("tutorial de conexão", () => {
  it("percentuais da referência por passo e ramo", () => {
    expect([0, 1, 2].map((i) => pct(null, i))).toEqual([0, 7, 13]); // boas-vindas, proxy, escolha
    expect(PASSOS.system_user.map((_, i) => pct("system_user", i + 3))).toEqual([20, 29, 33, 41, 50, 58, 66, 74, 87]);
    expect(PASSOS.app.map((_, i) => pct("app", i + 3))).toEqual([20, 31, 43, 54, 66, 83]);
  });
  it("só segue com todas as caixas marcadas", () => {
    const p = PASSOS.system_user[4]; // publicar: 2 caixas
    expect(podeSeguir(p, new Set(["publicar:0"]))).toBe(false);
    expect(podeSeguir(p, new Set(["publicar:0", "publicar:1"]))).toBe(true);
    expect(podeSeguir(PASSOS.system_user.at(-1), new Set())).toBe(true); // passo final não tem caixas
  });
  it("permissões: as 6 obrigatórias são as que o cadastro exige, e o usuário do sistema lista 14", () => {
    expect(OBRIGATORIAS).toEqual([...PERMISSOES_OBRIGATORIAS]);
    expect(PERMISSOES).toHaveLength(14);
    expect(new Set(PERMISSOES).size).toBe(14);
  });
  it("progresso guardado de outra versão não passa do último passo", () => {
    expect(passoValido("app", 20)).toBe(PASSOS.app.length + 2); // último passo do ramo
    expect(pct("app", passoValido("app", 20))).toBe(83);
    expect(passoValido(null, 5)).toBe(2);
    expect(passoValido("system_user", -3)).toBe(0);
  });
  it("[texto](url) vira link; o resto continua texto", () => {
    expect(partes("Abra a [página](https://developers.facebook.com/x) e siga.")).toEqual(["Abra a ", { label: "página", href: "https://developers.facebook.com/x" }, " e siga."]);
    expect(partes("[a](javascript:alert(1))")).toEqual(["[a](javascript:alert(1))"]); // só https vira link
  });
  it("?erro= só aceita códigos conhecidos", () => {
    expect(textoErro("sync")).toMatch(/sincronização falhou/);
    expect(textoErro("Clique aqui e ganhe")).toBeUndefined();
    expect(textoErro("toString")).toBeUndefined();
  });
});
