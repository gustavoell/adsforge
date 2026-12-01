import { describe, expect, it } from "vitest";
import { alturaPasta, checkFile, MAX_NIVEIS_PASTA, nivelPasta, safeFileName, verifyStored } from "@/lib/media-rules";

const MB = 1024 * 1024;

describe("checkFile", () => {
  it("aceita imagem e vídeo válidos", () => {
    expect(checkFile("a.JPG", "image/jpeg", MB)).toEqual({ ok: true, kind: "image", mime: "image/jpeg" });
    expect(checkFile("a.png", "image/png", MB).ok).toBe(true);
    expect(checkFile("a.webp", "image/webp", MB).ok).toBe(true);
    expect(checkFile("v.mp4", "video/mp4", 4096 * MB)).toEqual({ ok: true, kind: "video", mime: "video/mp4" });
    expect(checkFile("v.mov", "video/quicktime", MB).ok).toBe(true);
    expect(checkFile("v.mov", "", MB).ok).toBe(true); // alguns navegadores não informam o mime
  });
  it("recusa tipo, extensão e tamanho inválidos", () => {
    expect(checkFile("a.gif", "image/gif", MB).ok).toBe(false);
    expect(checkFile("a.exe", "application/octet-stream", MB).ok).toBe(false);
    expect(checkFile("a.jpg", "video/mp4", MB).ok).toBe(false);
    expect(checkFile("a.jpg", "image/jpeg", 30 * MB + 1).ok).toBe(false);
    expect(checkFile("v.mp4", "video/mp4", 4096 * MB + 1).ok).toBe(false);
    expect(checkFile("v.mp4", "video/mp4", 0).ok).toBe(false);
  });
  it("limite menor para importação por URL", () => {
    expect(checkFile("v.mp4", "video/mp4", 501 * MB, 500 * MB).ok).toBe(false);
    expect(checkFile("v.mp4", "video/mp4", 500 * MB, 500 * MB).ok).toBe(true);
  });
});

describe("safeFileName", () => {
  it("remove caminho, acentos e caracteres estranhos", () => {
    expect(safeFileName("../../Foto Ação (1).JPG")).toBe("Foto_Acao_1_.JPG");
    expect(safeFileName("....")).toBe("arquivo");
  });
});

describe("verifyStored", () => {
  it("aceita tamanho e mime reais corretos", () => {
    expect(verifyStored("image", "image/png", MB, "image/png")).toEqual({ ok: true });
  });
  it("recusa tamanho real acima do limite, vazio e mime diferente", () => {
    expect(verifyStored("image", "image/png", 31 * MB, "image/png").ok).toBe(false);
    expect(verifyStored("video", "video/mp4", 4097 * MB, "video/mp4").ok).toBe(false);
    expect(verifyStored("image", "image/png", 0, "image/png").ok).toBe(false);
    expect(verifyStored("image", "image/png", MB, "video/mp4").ok).toBe(false);
  });
});

describe("níveis de pasta", () => {
  const p = [{ id: "a", parent_id: null }, { id: "b", parent_id: "a" }, { id: "c", parent_id: "b" }, { id: "d", parent_id: "a" }];
  it("nivelPasta conta da raiz", () => {
    expect(nivelPasta(p, null)).toBe(0);
    expect(nivelPasta(p, "a")).toBe(1);
    expect(nivelPasta(p, "c")).toBe(3);
    expect(nivelPasta(p, "x")).toBe(0);
    expect(nivelPasta([{ id: "a", parent_id: "b" }, { id: "b", parent_id: "a" }], "a")).toBe(50); // ciclo não trava
  });
  it("alturaPasta conta as subpastas", () => {
    expect(alturaPasta(p, "a")).toBe(3);
    expect(alturaPasta(p, "c")).toBe(1);
    expect(nivelPasta(p, "d") + alturaPasta(p, "b") - 1 > MAX_NIVEIS_PASTA).toBe(false);
  });
});
