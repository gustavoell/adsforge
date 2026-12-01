import { describe, expect, it } from "vitest";
import { validarEmail, validarSenha } from "@/app/(app)/configuracoes/validar";

describe("validarSenha", () => {
  it("exige 8 caracteres e confirmação igual", () => {
    expect(validarSenha("1234567", "1234567")).toBe("A senha deve ter pelo menos 8 caracteres");
    expect(validarSenha("12345678", "12345679")).toBe("As senhas não coincidem");
    expect(validarSenha("12345678", "12345678")).toBeNull();
  });
});

describe("validarEmail", () => {
  it("valida formato, confirmação e diferença do atual", () => {
    expect(validarEmail("x@y", "x@y", "a@b.com")).toBe("Informe um e-mail válido");
    expect(validarEmail("n@b.com", "m@b.com", "a@b.com")).toBe("Os e-mails não coincidem");
    expect(validarEmail("A@b.com ", "a@B.com", "a@b.com")).toBe("O novo e-mail deve ser diferente do atual");
    expect(validarEmail("n@b.com", "N@b.com", "a@b.com")).toBeNull();
  });
});
