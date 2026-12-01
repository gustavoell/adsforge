import { describe, expect, it } from "vitest";
import { acao, ACOES, balde, contagens, FILTROS_PADRAO, filtrar, lerMemoria, loadVisoes, roasEValor, rotuloStatus, salvarMemoria, saveVisao, TODOS_BALDES, type Linha } from "@/lib/campanhas";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const L = (id: string, o: Partial<Linha> = {}): Linha => ({ id, name: `Camp ${id}`, status: "ACTIVE", effective: "ACTIVE", spend: 0, impressions: 0, ...o });
const rows = [
  L("1", { spend: 10, impressions: 500 }),
  L("2"), // ativa sem impressão
  L("3", { status: "PAUSED", effective: "PAUSED", spend: 5, impressions: 40 }),
  L("4", { effective: "DISAPPROVED", accountName: "Loja Sul" }),
];

describe("visões", () => {
  it("conta cada visão a partir das linhas", () => {
    expect(contagens(rows)).toEqual({ todas: 4, gastando: 2, sem_entrega: 1, reprovados: 1 });
  });
  it("filtra por visão, status, reprovados e busca (nome, id ou conta)", () => {
    const f = { ...FILTROS_PADRAO };
    expect(filtrar(rows, { ...f, visao: "sem_entrega" }).map((r) => r.id)).toEqual(["2"]);
    expect(filtrar(rows, { ...f, status: ["off"] }).map((r) => r.id)).toEqual(["3"]);
    expect(filtrar(rows, { ...f, status: ["active"] }).map((r) => r.id)).toEqual(["1", "2"]);
    expect(filtrar(rows, { ...f, status: ["notDelivering"] }).map((r) => r.id)).toEqual(["4"]);
    expect(filtrar(rows, { ...f, status: [] })).toEqual([]);
    expect(filtrar(rows, { ...f, q: "loja sul" }).map((r) => r.id)).toEqual(["4"]);
    expect(filtrar(rows, { ...f, reprovados: true }).map((r) => r.id)).toEqual(["4"]);
    expect(filtrar(rows, { ...f, q: " camp 3" }).map((r) => r.id)).toEqual(["3"]);
  });
});

describe("visões salvas", () => {
  it("salva, relê e substitui pelo mesmo nome", () => {
    const s = mem();
    saveVisao(s, "Minhas", { ...FILTROS_PADRAO, status: ["active"], contas: ["a"] });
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
    expect(lanceLabel("COST_CAP")).toBe("Meta de custo por resultado");
    expect(lanceLabel(undefined)).toBe("");
    expect(lanceLabel("XYZ")).toBe("Outra");
  });
});

describe("status de veiculação (baldes da referência)", () => {
  it("agrupa os effective_status como a referência", () => {
    expect(balde("ACTIVE")).toBe("active");
    expect(balde("PAUSED")).toBe("off");
    expect(balde("ADSET_PAUSED")).toBe("inactive");
    expect(balde("PENDING_REVIEW")).toBe("pending");
    expect(balde("DISAPPROVED")).toBe("notDelivering");
    expect(balde("ARCHIVED")).toBe("completed");
    expect(balde("DELETED")).toBe("deleted");
    expect(balde("XYZ")).toBe("off");
  });
  it("texto do gatilho", () => {
    expect(rotuloStatus(TODOS_BALDES)).toBe("Todos os Status");
    expect(rotuloStatus([])).toBe("Nenhum status");
    expect(rotuloStatus(["pending"])).toBe("Pendente");
    expect(rotuloStatus(["pending", "off"])).toBe("2 status");
  });
  it("visão salva no formato antigo é convertida", () => {
    const s = mem();
    s.setItem("adsforge:visoes-campanhas", JSON.stringify([{ name: "v", filtros: { ...FILTROS_PADRAO, status: "pausadas" } }]));
    expect(loadVisoes(s)[0].filtros.status).toEqual(["off"]);
  });
});

describe("métricas", () => {
  const a = [{ action_type: "offsite_conversion.fb_pixel_purchase", value: "3" }, { action_type: "omni_purchase", value: "4" }];
  it("primeiro action_type da lista vence; ausente vira 0", () => {
    expect(acao(a, ACOES.purchase)).toBe(4);
    expect(acao(a, ACOES.lead)).toBe(0);
    expect(acao(undefined, ACOES.lead)).toBe(0);
  });
  it("ROAS da Meta ou valor / gasto", () => {
    expect(roasEValor(10, [{ action_type: "omni_purchase", value: "2.5" }], undefined)).toEqual({ roas: 2.5, valor: 25 });
    expect(roasEValor(10, undefined, [{ action_type: "purchase", value: "30" }])).toEqual({ roas: 3, valor: 30 });
    expect(roasEValor(0, undefined, undefined)).toEqual({ roas: 0, valor: 0 });
  });
});

describe("memória da tela", () => {
  it("grava e relê só valores válidos", () => {
    const s = mem();
    salvarMemoria(s, { contas: ["a"], periodo: "30d", aba: "adset", status: ["active"] });
    expect(lerMemoria(s)).toEqual({ contas: ["a"], periodo: "30d", aba: "adset", status: ["active"] });
    s.setItem("adsforge:campanhas", JSON.stringify({ contas: [1], periodo: "x", aba: "y", status: ["?"] }));
    expect(lerMemoria(s)).toEqual({});
    s.setItem("adsforge:campanhas", "{");
    expect(lerMemoria(s)).toEqual({});
  });
});
