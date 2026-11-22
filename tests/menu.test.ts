import { describe, expect, it } from "vitest";
import { MENU_GROUPS, menuItems } from "@/lib/menu";

describe("menuItems", () => {
  it("ordem do menu (botão Criar campanha primeiro)", () => {
    expect(menuItems.map((i) => i.label)).toEqual([
      "Criar campanha", "Dashboard", "Conexões", "Contas de anúncio", "Páginas", "Catálogo", "Pixels",
      "Campanhas", "Fila de processamento", "Biblioteca de mídia", "Públicos", "Presets",
      "Tutoriais", "Central de ajuda", "Métricas", "Histórico", "Configurações",
    ]);
  });
  it("grupo Ativos é contíguo e tem ícone", () => {
    const idx = menuItems.map((i, n) => (i.group === "Ativos" ? n : -1)).filter((n) => n >= 0);
    expect(idx).toEqual([3, 4, 5, 6]);
    expect(MENU_GROUPS.Ativos).toBeDefined();
  });
  it("seções", () => {
    const sec = (l: string) => menuItems.find((i) => i.label === l)?.section;
    expect(sec("Públicos")).toBe("Gestão de anúncios");
    expect(sec("Métricas")).toBe("Relatórios");
    expect(sec("Tutoriais")).toBe("Aprendizado");
    expect(sec("Pixels")).toBe("Contas");
  });
  it("só Configurações é exclusiva do dono", () => {
    expect(menuItems.filter((i) => i.donoOnly).map((i) => i.label)).toEqual(["Configurações"]);
  });
});
