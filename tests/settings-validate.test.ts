import { describe, expect, it } from "vitest";
import { validateEmail, validatePassword } from "@/app/(app)/configuracoes/validate";

describe("validatePassword", () => {
  it("requires 8 characters and a matching confirmation", () => {
    expect(validatePassword("1234567", "1234567")).toBe("A senha deve ter pelo menos 8 caracteres");
    expect(validatePassword("12345678", "12345679")).toBe("As senhas não coincidem");
    expect(validatePassword("12345678", "12345678")).toBeNull();
  });
});

describe("validateEmail", () => {
  it("validates format, confirmation and difference from the current one", () => {
    expect(validateEmail("x@y", "x@y", "a@b.com")).toBe("Informe um e-mail válido");
    expect(validateEmail("n@b.com", "m@b.com", "a@b.com")).toBe("Os e-mails não coincidem");
    expect(validateEmail("A@b.com ", "a@B.com", "a@b.com")).toBe("O novo e-mail deve ser diferente do atual");
    expect(validateEmail("n@b.com", "N@b.com", "a@b.com")).toBeNull();
  });
});
