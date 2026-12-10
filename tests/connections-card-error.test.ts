import { describe, expect, it } from "vitest";
import { cardError } from "@/app/(app)/conexoes/card-error";

describe("cardError", () => {
  it("replaces the raw Meta token error with the Portuguese message", () => {
    expect(cardError("Invalid OAuth access token - Cannot parse access token")).toMatch(/^Token expirado ou inválido/);
    expect(cardError("Error validating access token: Session has expired on Friday")).toMatch(/^Token expirado ou inválido/);
  });
  it("keeps messages already in Portuguese and the empty one", () => {
    expect(cardError("Acesso removido no Facebook")).toBe("Acesso removido no Facebook");
    expect(cardError(null)).toBeNull();
  });
});
