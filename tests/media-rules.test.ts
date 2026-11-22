import { describe, expect, it } from "vitest";
import { checkFile, safeFileName, verifyStored } from "@/lib/media-rules";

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
