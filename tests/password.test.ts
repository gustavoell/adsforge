import { describe, expect, it } from "vitest";
import { passwordError, passwordStrength } from "@/lib/auth/password";

describe("passwordError", () => {
  it("follows the reference order", () => {
    expect(passwordError("Abc", "Abd")).toBe("As senhas não coincidem");
    expect(passwordError("Ab1!", "Ab1!")).toBe("A senha deve ter pelo menos 8 caracteres");
    expect(passwordError("abcdefg1!", "abcdefg1!")).toMatch(/maiúscula/);
    expect(passwordError("ABCDEFG1!", "ABCDEFG1!")).toMatch(/minúscula/);
    expect(passwordError("Abcdefgh!", "Abcdefgh!")).toMatch(/número/);
    expect(passwordError("Abcdefgh1", "Abcdefgh1")).toMatch(/caractere especial/);
  });
  it("accepts a complete password, including [ ] / and backtick", () => {
    expect(passwordError("Abcdefg1!", "Abcdefg1!")).toBeNull();
    for (const c of ["[", "]", "/", "`", "-", "'", '"']) expect(passwordError(`Abcdefg1${c}`, `Abcdefg1${c}`)).toBeNull();
  });
});

describe("passwordStrength", () => {
  it("lights 1 bar every 3 characters and changes level at 8 and 12", () => {
    expect(passwordStrength(2)).toEqual({ bars: 0, level: "fraca", text: "Mínimo 8 caracteres" });
    expect(passwordStrength(7)).toMatchObject({ bars: 2, level: "fraca" });
    expect(passwordStrength(8)).toMatchObject({ bars: 2, level: "boa", text: "Boa senha" });
    expect(passwordStrength(12)).toMatchObject({ bars: 4, level: "forte", text: "Senha forte" });
    expect(passwordStrength(30).bars).toBe(4);
  });
});
