import { describe, expect, it } from "vitest";
import { contagens, FILTROS_PADRAO, filtrar, loadVisoes, saveVisao, type Linha } from "@/lib/campanhas";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const L = (id: string, o: Partial<Linha> = {}): Linha => ({ id, name: `Camp ${id}`, status: "ACTIVE", effective: "ACTIVE", spend: 0, impressions: 0, ...o });
const rows = [
  L("1", { spend: 10, impressions: 500 }),
  L("2"), // ativa sem impressão
  L("3", { status: "PAUSED", effective: "PAUSED", spend: 5, impressions: 40 }),
  L("4", { effective: "DISAPPROVED" }),
];

describe("visões", () => {
  it("conta cada visão a partir das linhas", () => {
    expect(contagens(rows)).toEqual({ todas: 4, gastando: 2, sem_entrega: 1, reprovados: 1 });
  });
  it("filtra por visão, status, reprovados e busca (nome ou id)", () => {
    const f = { ...FILTROS_PADRAO };
    expect(filtrar(rows, { ...f, visao: "sem_entrega" }).map((r) => r.id)).toEqual(["2"]);
    expect(filtrar(rows, { ...f, status: "pausadas" }).map((r) => r.id)).toEqual(["3"]);
    expect(filtrar(rows, { ...f, status: "ativas" }).map((r) => r.id)).toEqual(["1", "2", "4"]);
    expect(filtrar(rows, { ...f, reprovados: true }).map((r) => r.id)).toEqual(["4"]);
    expect(filtrar(rows, { ...f, q: " camp 3" }).map((r) => r.id)).toEqual(["3"]);
  });
});

describe("visões salvas", () => {
  it("salva, relê e substitui pelo mesmo nome", () => {
    const s = mem();
    saveVisao(s, "Minhas", { ...FILTROS_PADRAO, status: "ativas", contas: ["a"] });
    saveVisao(s, "Minhas", { ...FILTROS_PADRAO, q: "x" });
    const l = loadVisoes(s);
    expect(l).toHaveLength(1);
    expect(l[0].filtros.q).toBe("x");
  });
  it("nome vazio não salva; JSON ruim ou item inválido vira lista vazia", () => {
    const s = mem();
    expect(saveVisao(s, "  ", FILTROS_PADRAO)).toEqual([]);
    s.setItem("adsforge:visoes-campanhas", "{");
    expect(loadVisoes(s)).toEqual([]);
    s.setItem("adsforge:visoes-campanhas", JSON.stringify([{ name: "x", filtros: { status: "?" } }]));
    expect(loadVisoes(s)).toEqual([]);
    expect(loadVisoes(null)).toEqual([]);
  });
});

import { lanceLabel } from "@/lib/campanhas";
describe("lanceLabel", () => {
  it("traduz a estratégia; vazio fica vazio", () => {
    expect(lanceLabel("COST_CAP")).toBe("Meta de custo");
    expect(lanceLabel(undefined)).toBe("");
    expect(lanceLabel("XYZ")).toBe("Outra");
  });
});
