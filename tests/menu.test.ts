import { describe, expect, it } from "vitest";
import { MENU_GROUPS, menuItems } from "@/lib/menu";

describe("menuItems", () => {
  it("menu order (Create campaign button first)", () => {
    expect(menuItems.map((i) => i.label)).toEqual([
      "Criar Nova Campanha", "Dashboard", "Perfis Facebook", "Contas de Anúncio", "Páginas", "Catálogo", "Pixels",
      "Campanhas", "Fila de Processamento", "Biblioteca de Mídia", "Públicos", "Presets",
      "Tutoriais", "Central de Ajuda", "Relatórios", "Métricas", "Histórico", "Configurações",
    ]);
  });
  it("the Contingência group is contiguous and has an icon", () => {
    const idx = menuItems.map((i, n) => (i.group === "Contingência" ? n : -1)).filter((n) => n >= 0);
    expect(idx).toEqual([3, 4, 5, 6]);
    expect(MENU_GROUPS["Contingência"]).toBeDefined();
  });
  it("sections", () => {
    const sec = (l: string) => menuItems.find((i) => i.label === l)?.section;
    expect(sec("Públicos")).toBe("Gestão de Anúncios");
    expect(sec("Métricas")).toBe("Relatórios");
    expect(sec("Tutoriais")).toBe("Aprendizado");
    expect(sec("Pixels")).toBe("Contas");
  });
  it("Relatórios, Métricas, Histórico and Configurações leave the side menu (they only provide the top title); Presets stays, it is the only path", () => {
    expect(menuItems.filter((i) => i.hidden).map((i) => i.label)).toEqual(["Relatórios", "Métricas", "Histórico", "Configurações"]);
  });
  it("no owner-only item (the Equipe tab is the one that is)", () => {
    expect(menuItems.filter((i) => i.ownerOnly).map((i) => i.label)).toEqual([]);
  });
  it("every menu item fits the icon rail (short label of up to 9 letters)", () => {
    const tooLong = menuItems.filter((i) => !i.hidden && !i.primary && (i.shortLabel ?? i.label).length > 9).map((i) => i.label);
    expect(tooLong).toEqual([]);
  });
});
