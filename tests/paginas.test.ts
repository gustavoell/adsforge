import { describe, expect, it } from "vitest";
import { casaApta, casaStatus, COLUNAS_PADRAO, COLUNAS_PAGINAS, lerOrdem, ordemSlots, proximaOrdem, salvarOrdem, slotsDaPagina, STATUS_OPCOES } from "@/app/(app)/paginas/logica";
import { loadVisible, saveVisible, sortRows } from "@/lib/table";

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

describe("Páginas: Slots Disponíveis", () => {
  const lido = "2026-12-09T13:00:00.000Z";

  it("a coluna aparece por padrão logo depois de Página", () => {
    expect(COLUNAS_PAGINAS.slice(0, 2)).toEqual(["pagina", "slots"]);
    expect(COLUNAS_PADRAO).toContain("slots");
  });

  it("livres = limite - em uso; nunca negativo quando a página passou do limite", () => {
    expect(slotsDaPagina({ ads_limit: 250, ads_running: 40, ads_volume_synced_at: lido })).toEqual({ usados: 40, limite: 250, livres: 210, sincronizadoEm: lido });
    expect(slotsDaPagina({ ads_limit: 100, ads_running: 130, ads_volume_synced_at: lido })?.livres).toBe(0);
  });

  it("sem limite informado pela Meta não inventa slots livres; nunca sincronizada não mostra número", () => {
    expect(slotsDaPagina({ ads_limit: null, ads_running: 7, ads_volume_synced_at: lido })).toEqual({ usados: 7, limite: null, livres: null, sincronizadoEm: lido });
    expect(slotsDaPagina({ ads_limit: 250, ads_running: 3, ads_volume_synced_at: null })).toBeNull();
    expect(slotsDaPagina(undefined)).toBeNull(); // banco sem a 0028
  });

  it("ordena por slots livres: sem limite informado depois de qualquer número, não sincronizada sempre no fim", () => {
    const pag = (nome: string, ads_limit: number | null, ads_running: number | null) => ({ nome, slots: slotsDaPagina({ ads_limit, ads_running, ads_volume_synced_at: ads_running === null ? null : lido }) });
    const rows = [pag("nunca", 250, null), pag("sem-limite", null, 4), pag("cheia", 10, 10), pag("folgada", 250, 3)];
    const ordem = (dir: "asc" | "desc") => sortRows(rows, (r) => ordemSlots(r.slots), dir).map((r) => r.nome);
    expect(ordem("asc")).toEqual(["cheia", "folgada", "sem-limite", "nunca"]);
    expect(ordem("desc")).toEqual(["sem-limite", "folgada", "cheia", "nunca"]);
  });
});
