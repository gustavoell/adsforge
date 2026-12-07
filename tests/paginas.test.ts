import { describe, expect, it } from "vitest";
import { casaApta, casaStatus, COLUNAS_PADRAO, COLUNAS_PAGINAS, lerOrdem, proximaOrdem, salvarOrdem, STATUS_OPCOES } from "@/app/(app)/paginas/logica";
import { loadVisible, saveVisible } from "@/lib/table";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("Páginas: filtro de status", () => {
  it("sem filtro passa tudo; sem permissão e blacklist filtram corretamente; o resto não casa (sem dado)", () => {
    expect(casaStatus("", true)).toBe(true);
    expect(casaStatus("sem_permissao", false)).toBe(true);
    expect(casaStatus("sem_permissao", true)).toBe(false);
    expect(casaStatus("blacklist", true, true)).toBe(true);
    expect(casaStatus("blacklist", true, false)).toBe(false);
    expect(casaStatus("suspensa", false)).toBe(false);
  });
});

describe("Páginas: opções de Status e filtro Aptas na conta", () => {
  it("Blacklist vem logo depois de Suspensas e está ativa (sem indisponivel)", () => {
    const v = STATUS_OPCOES.map((o) => o.value);
    expect(v.slice(0, 5)).toEqual(["ok", "alguns", "risco", "suspensa", "blacklist"]);
    expect(STATUS_OPCOES.filter((o) => o.indisponivel)).toEqual([]);
  });

  it("sem conta passa tudo; com conta, só os fb ids aptos", () => {
    expect(casaApta(null, "123")).toBe(true);
    const s = new Set(["111"]);
    expect(casaApta(s, "111")).toBe(true);
    expect(casaApta(s, "222")).toBe(false);
    expect(casaApta(new Set(), "111")).toBe(false);
  });
});

describe("Páginas: ordenação", () => {
  it("cicla sobe, desce, neutro e recomeça em outra coluna", () => {
    const a = proximaOrdem(null, "pagina");
    expect(a).toEqual({ col: "pagina", dir: "asc" });
    const b = proximaOrdem(a, "pagina");
    expect(b).toEqual({ col: "pagina", dir: "desc" });
    expect(proximaOrdem(b, "pagina")).toBeNull();
    expect(proximaOrdem(b, "status")).toEqual({ col: "status", dir: "asc" });
  });

  it("guarda e lê; descarta coluna sumida e valor ruim", () => {
    const s = mem();
    salvarOrdem(s, "paginas", { col: "status", dir: "desc" });
    expect(lerOrdem(s, "paginas", ["pagina", "status"])).toEqual({ col: "status", dir: "desc" });
    expect(lerOrdem(s, "paginas", ["pagina"])).toBeNull();
    s.setItem("adsforge:ordem:paginas", "{ruim");
    expect(lerOrdem(s, "paginas", ["status"])).toBeNull();
    expect(lerOrdem(null, "paginas", ["status"])).toBeNull();
  });
});

describe("Páginas: colunas", () => {
  it("não expõe coluna pools e descarta preferência antiga salva no navegador", () => {
    const atuais = [...COLUNAS_PAGINAS];
    const padrao = [...COLUNAS_PADRAO];
    expect(atuais).not.toContain("pools");
    expect(padrao).not.toContain("ig");

    const s = mem();
    saveVisible(s, "paginas", ["pagina", "status", "pools"], [...atuais, "pools"]);
    expect(loadVisible(s, "paginas", atuais, padrao)).toEqual(["pagina", "status"]);
    salvarOrdem(s, "paginas", { col: "pools", dir: "asc" });
    expect(lerOrdem(s, "paginas", atuais)).toBeNull();
  });
});
