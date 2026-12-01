import { describe, expect, it } from "vitest";
import { erroSenha, forcaSenha } from "@/lib/auth/senha";

describe("erroSenha", () => {
  it("segue a ordem da referência", () => {
    expect(erroSenha("Abc", "Abd")).toBe("As senhas não coincidem");
    expect(erroSenha("Ab1!", "Ab1!")).toBe("A senha deve ter pelo menos 8 caracteres");
    expect(erroSenha("abcdefg1!", "abcdefg1!")).toMatch(/maiúscula/);
    expect(erroSenha("ABCDEFG1!", "ABCDEFG1!")).toMatch(/minúscula/);
    expect(erroSenha("Abcdefgh!", "Abcdefgh!")).toMatch(/número/);
    expect(erroSenha("Abcdefgh1", "Abcdefgh1")).toMatch(/caractere especial/);
  });
  it("aceita senha completa, inclusive com [ ] / e crase", () => {
    expect(erroSenha("Abcdefg1!", "Abcdefg1!")).toBeNull();
    for (const c of ["[", "]", "/", "`", "-", "'", '"']) expect(erroSenha(`Abcdefg1${c}`, `Abcdefg1${c}`)).toBeNull();
  });
});

describe("forcaSenha", () => {
  it("acende 1 barra a cada 3 caracteres e muda de nível em 8 e 12", () => {
    expect(forcaSenha(2)).toEqual({ barras: 0, nivel: "fraca", texto: "Mínimo 8 caracteres" });
    expect(forcaSenha(7)).toMatchObject({ barras: 2, nivel: "fraca" });
    expect(forcaSenha(8)).toMatchObject({ barras: 2, nivel: "boa", texto: "Boa senha" });
    expect(forcaSenha(12)).toMatchObject({ barras: 4, nivel: "forte", texto: "Senha forte" });
    expect(forcaSenha(30).barras).toBe(4);
  });
});
