import { describe, expect, it } from "vitest";
import { contador, dataComentario, juntarComentarios, paraComentario, validarComentario, type Comentario } from "@/app/(app)/tutoriais/comentarios-logica";

describe("validarComentario", () => {
  it("conta sem os espaços das pontas", () => {
    expect(validarComentario("")).toBe("curto");
    expect(validarComentario("  a  ")).toBe("curto");
    expect(validarComentario(" ok ")).toBeNull();
    expect(validarComentario("x".repeat(1000))).toBeNull();
    expect(validarComentario(`  ${"x".repeat(1000)}  `)).toBeNull();
    expect(validarComentario("x".repeat(1001))).toBe("longo");
  });
});

describe("contador", () => {
  it("ponto de milhar", () => {
    expect(contador(0)).toBe("0");
    expect(contador(1000)).toBe("1.000");
  });
});

describe("dataComentario", () => {
  const agora = new Date("2026-12-01T15:00:00Z");
  it("relativa até 7 dias", () => {
    expect(dataComentario("2026-12-01T14:55:00Z", agora)).toBe("há 5 minutos");
    expect(dataComentario("2026-12-01T12:00:00Z", agora)).toBe("há 3 horas");
    expect(dataComentario("2026-11-30T15:00:00Z", agora)).toBe("ontem");
    expect(dataComentario("2026-11-26T15:00:00Z", agora)).toBe("há 5 dias");
  });
  it("absoluta a partir de 7 dias", () => {
    expect(dataComentario("2026-11-24T15:00:00Z", agora)).toBe("24 de nov. de 2026");
  });
});

describe("paraComentario e juntarComentarios", () => {
  const linha = { id: "1", user_id: "u1", author_name: "Ana", body: "Bom", created_at: "2026-12-01T10:00:00Z" };
  it("marca os meus", () => {
    expect(paraComentario(linha, "u1")).toEqual({ id: "1", autor: "Ana", texto: "Bom", criado: linha.created_at, meu: true });
    expect(paraComentario({ ...linha, user_id: null }, "u1").meu).toBe(false);
  });
  it("não repete comentários já mostrados", () => {
    const c = (id: string): Comentario => ({ id, autor: "A", texto: "t", criado: "", meu: false });
    expect(juntarComentarios([c("1"), c("2")], [c("2"), c("3")]).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("1ª página que anda depois de publicar não perde o antigo último (como em Carregar mais)", () => {
    const c = (id: string): Comentario => ({ id, autor: "A", texto: "t", criado: "", meu: false });
    const extras = juntarComentarios(juntarComentarios([c("1"), c("2")], []), [c("3")]); // 1ª página + 2ª
    const andou = [c("novo"), c("1")]; // o "2" saiu da 1ª página do servidor
    expect(juntarComentarios(andou, extras).map((x) => x.id)).toEqual(["novo", "1", "2", "3"]);
  });
});
