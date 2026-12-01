import { describe, expect, it } from "vitest";
import { erroDoCartao } from "@/app/(app)/conexoes/erro-cartao";

describe("erroDoCartao", () => {
  it("troca o erro cru de token da Meta pela mensagem em português", () => {
    expect(erroDoCartao("Invalid OAuth access token - Cannot parse access token")).toMatch(/^Token expirado ou inválido/);
    expect(erroDoCartao("Error validating access token: Session has expired on Friday")).toMatch(/^Token expirado ou inválido/);
  });
  it("mantém as mensagens já em português e o vazio", () => {
    expect(erroDoCartao("Acesso removido no Facebook")).toBe("Acesso removido no Facebook");
    expect(erroDoCartao(null)).toBeNull();
  });
});
