import { describe, expect, it } from "vitest";
import { menuItems } from "@/lib/menu";

describe("menuItems", () => {
  it("ordem exata da fase 1 (botão Criar campanha primeiro)", () => {
    expect(menuItems.map((i) => i.label)).toEqual([
      "Criar campanha", "Dashboard", "Conexões", "Contas de anúncio", "Campanhas",
      "Páginas", "Fila", "Biblioteca de mídia", "Presets", "Histórico", "Configurações",
    ]);
  });
  it("só Configurações é exclusiva do dono", () => {
    expect(menuItems.filter((i) => i.donoOnly).map((i) => i.label)).toEqual(["Configurações"]);
  });
});
