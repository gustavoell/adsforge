import { describe, expect, it } from "vitest";
import { cartaoSlots, somarSlots } from "@/app/(app)/dashboard/slots";

const lido = "2026-12-09T12:00:00Z";
let seq = 0;
const pag = (ads_limit: number | null, ads_running: number | null, extra: { fb_page_id?: string; blacklisted?: boolean; ads_volume_synced_at?: string | null } = {}) =>
  ({ fb_page_id: String(++seq), blacklisted: false, ads_limit, ads_running, ads_volume_synced_at: lido, ...extra });

describe("somarSlots", () => {
  it("soma livres e limite só das páginas sincronizadas fora da blacklist", () => {
    const soma = somarSlots([
      pag(250, 40),
      pag(100, 130), // acima do limite: 0 livres, como na tela Páginas
      pag(250, 0, { blacklisted: true }),
      pag(250, 10, { ads_volume_synced_at: null }),
      pag(null, null), // banco sem leitura de ads_running
    ]);
    expect(soma).toEqual({ livres: 210, limite: 350, paginas: 2, semLimite: 0 });
  });

  it("página sem limite informado conta entre as páginas, mas não reduz nem soma ao limite", () => {
    expect(somarSlots([pag(250, 40), pag(null, 7)])).toEqual({ livres: 210, limite: 250, paginas: 2, semLimite: 1 });
  });

  it("a mesma página vista por dois perfis (uma linha por conexão) conta uma vez", () => {
    expect(somarSlots([pag(250, 40, { fb_page_id: "10" }), pag(250, 40, { fb_page_id: "10" })])).toEqual({ livres: 210, limite: 250, paginas: 1, semLimite: 0 });
  });

  it("blacklist é por linha: a página entra pela linha fora da blacklist", () => {
    expect(somarSlots([pag(250, 40, { fb_page_id: "10", blacklisted: true }), pag(250, 40, { fb_page_id: "10" })])).toEqual({ livres: 210, limite: 250, paginas: 1, semLimite: 0 });
    expect(somarSlots([pag(250, 40, { fb_page_id: "10", blacklisted: true }), pag(250, 40, { fb_page_id: "10", ads_volume_synced_at: null })])).toBeNull();
  });

  it("linhas da mesma página com volumes diferentes ficam com a que deixa menos livres", () => {
    expect(somarSlots([pag(null, 7, { fb_page_id: "10" }), pag(250, 200, { fb_page_id: "10" }), pag(250, 40, { fb_page_id: "10" })])).toEqual({ livres: 50, limite: 250, paginas: 1, semLimite: 0 });
  });

  it("sem página sincronizada (ou só na blacklist) devolve null", () => {
    expect(somarSlots([])).toBeNull();
    expect(somarSlots([pag(250, 10, { ads_volume_synced_at: null }), pag(250, 10, { blacklisted: true })])).toBeNull();
  });
});

describe("cartaoSlots", () => {
  it("null mostra Não sincronizado", () => {
    expect(cartaoSlots(null)).toEqual({ value: "—", trend: "Não sincronizado" });
  });

  it("mostra livres / limite e o nº de páginas", () => {
    expect(cartaoSlots({ livres: 1210, limite: 1350, paginas: 3, semLimite: 0 })).toEqual({ value: "1.210 / 1.350", sub: "3 páginas", trend: undefined });
    expect(cartaoSlots({ livres: 210, limite: 250, paginas: 1, semLimite: 0 }).sub).toBe("1 página");
  });

  it("avisa as páginas sem limite e, se todas forem, mostra Sem limite", () => {
    expect(cartaoSlots({ livres: 210, limite: 250, paginas: 2, semLimite: 1 }).trend).toBe("1 sem limite");
    expect(cartaoSlots({ livres: 0, limite: 0, paginas: 2, semLimite: 2 })).toEqual({ value: "Sem limite", sub: "2 páginas", trend: undefined });
  });
});
