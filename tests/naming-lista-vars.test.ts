import { describe, expect, it } from "vitest";
import { posListaVars } from "@/lib/naming";

const p = { x: 100, y: 50, w: 1000, h: 500 }; // Popup de 50 a 550

describe("posListaVars", () => {
  it("abre embaixo quando cabe, sem cortar a altura", () => {
    expect(posListaVars(p, { left: 300, top: 80, bottom: 100 })).toEqual({ left: 200, alt: 320, top: 56 });
  });
  it("abre em cima quando embaixo falta espaço e em cima sobra mais", () => {
    expect(posListaVars(p, { left: 300, top: 480, bottom: 500 })).toEqual({ left: 200, alt: 320, bottom: 76 });
  });
  it("sem espaço inteiro em nenhum lado, limita a altura ao lado maior", () => {
    // embaixo 200, em cima 180: fica embaixo com 188px
    expect(posListaVars(p, { left: 300, top: 230, bottom: 350 })).toEqual({ left: 200, alt: 188, top: 306 });
    // embaixo 150, em cima 230: vai para cima com 218px
    expect(posListaVars(p, { left: 300, top: 280, bottom: 400 })).toEqual({ left: 200, alt: 218, bottom: 276 });
  });
  it("não passa da borda direita do Popup", () => {
    expect(posListaVars(p, { left: 1090, top: 80, bottom: 100 }).left).toBe(730);
  });
});
