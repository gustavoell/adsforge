import { describe, expect, it } from "vitest";
import { casaStatus, lerOrdem, proximaOrdem, salvarOrdem } from "@/app/(app)/paginas/logica";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("Páginas: filtro de status", () => {
  it("sem filtro passa tudo; sem permissão = can_advertise false; o resto não casa (sem dado)", () => {
    expect(casaStatus("", true)).toBe(true);
    expect(casaStatus("sem_permissao", false)).toBe(true);
    expect(casaStatus("sem_permissao", true)).toBe(false);
    expect(casaStatus("suspensa", false)).toBe(false);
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
