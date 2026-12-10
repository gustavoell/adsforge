import { describe, expect, it } from "vitest";
import { MENU_GROUPS, menuItems } from "@/lib/menu";

describe("menuItems", () => {
  it("ordem do menu (botão Criar campanha primeiro)", () => {
    expect(menuItems.map((i) => i.label)).toEqual([
      "Criar Nova Campanha", "Dashboard", "Perfis Facebook", "Contas de Anúncio", "Páginas", "Catálogo", "Pixels",
      "Campanhas", "Fila de Processamento", "Biblioteca de Mídia", "Públicos", "Presets",
      "Tutoriais", "Central de Ajuda", "Relatórios", "Métricas", "Histórico", "Configurações",
    ]);
  });
  it("grupo Contingência é contíguo e tem ícone", () => {
    const idx = menuItems.map((i, n) => (i.group === "Contingência" ? n : -1)).filter((n) => n >= 0);
    expect(idx).toEqual([3, 4, 5, 6]);
    expect(MENU_GROUPS["Contingência"]).toBeDefined();
  });
  it("seções", () => {
    const sec = (l: string) => menuItems.find((i) => i.label === l)?.section;
    expect(sec("Públicos")).toBe("Gestão de Anúncios");
    expect(sec("Métricas")).toBe("Relatórios");
    expect(sec("Tutoriais")).toBe("Aprendizado");
    expect(sec("Pixels")).toBe("Contas");
  });
  it("Relatórios, Métricas, Histórico e Configurações saem do menu lateral (só dão o título do topo); Presets fica, é o único caminho", () => {
    expect(menuItems.filter((i) => i.hidden).map((i) => i.label)).toEqual(["Relatórios", "Métricas", "Histórico", "Configurações"]);
  });
  it("nenhum item exclusivo do dono (a aba Equipe é que é)", () => {
    expect(menuItems.filter((i) => i.donoOnly).map((i) => i.label)).toEqual([]);
  });
  it("todo item do menu cabe no trilho de ícones (rótulo curto de até 9 letras)", () => {
    const longos = menuItems.filter((i) => !i.hidden && !i.primary && (i.curto ?? i.label).length > 9).map((i) => i.label);
    expect(longos).toEqual([]);
  });
});
