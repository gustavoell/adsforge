import { describe, expect, it } from "vitest";
import { cantoMaisProximo } from "@/components/help-bubble";

describe("cantoMaisProximo", () => {
  it("solta no canto da metade da tela onde o botão parou", () => {
    expect(cantoMaisProximo(1000, 700, 1200, 800)).toBe("bottom-right");
    expect(cantoMaisProximo(100, 700, 1200, 800)).toBe("bottom-left");
    expect(cantoMaisProximo(1000, 100, 1200, 800)).toBe("top-right");
    expect(cantoMaisProximo(100, 100, 1200, 800)).toBe("top-left");
  });
});
