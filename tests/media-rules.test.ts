import { describe, expect, it } from "vitest";
import { folderHeight, checkFile, MAX_FOLDER_DEPTH, folderDepth, safeFileName, verifyStored } from "@/lib/media-rules";

const MB = 1024 * 1024;

describe("checkFile", () => {
  it("accepts valid images and videos", () => {
    expect(checkFile("a.JPG", "image/jpeg", MB)).toEqual({ ok: true, kind: "image", mime: "image/jpeg" });
    expect(checkFile("a.png", "image/png", MB).ok).toBe(true);
    expect(checkFile("a.webp", "image/webp", MB).ok).toBe(true);
    expect(checkFile("v.mp4", "video/mp4", 4096 * MB)).toEqual({ ok: true, kind: "video", mime: "video/mp4" });
    expect(checkFile("v.mov", "video/quicktime", MB).ok).toBe(true);
    expect(checkFile("v.mov", "", MB).ok).toBe(true); // some browsers do not report the mime
  });
  it("rejects invalid type, extension and size", () => {
    expect(checkFile("a.gif", "image/gif", MB).ok).toBe(false);
    expect(checkFile("a.exe", "application/octet-stream", MB).ok).toBe(false);
    expect(checkFile("a.jpg", "video/mp4", MB).ok).toBe(false);
    expect(checkFile("a.jpg", "image/jpeg", 30 * MB + 1).ok).toBe(false);
    expect(checkFile("v.mp4", "video/mp4", 4096 * MB + 1).ok).toBe(false);
    expect(checkFile("v.mp4", "video/mp4", 0).ok).toBe(false);
  });
  it("smaller limit for URL import", () => {
    expect(checkFile("v.mp4", "video/mp4", 501 * MB, 500 * MB).ok).toBe(false);
    expect(checkFile("v.mp4", "video/mp4", 500 * MB, 500 * MB).ok).toBe(true);
  });
});

describe("safeFileName", () => {
  it("removes path, accents and odd characters", () => {
    expect(safeFileName("../../Foto Ação (1).JPG")).toBe("Foto_Acao_1_.JPG");
    expect(safeFileName("....")).toBe("arquivo");
  });
});

describe("verifyStored", () => {
  it("accepts correct real size and mime", () => {
    expect(verifyStored("image", "image/png", MB, "image/png")).toEqual({ ok: true });
  });
  it("rejects real size above the limit, empty and a different mime", () => {
    expect(verifyStored("image", "image/png", 31 * MB, "image/png").ok).toBe(false);
    expect(verifyStored("video", "video/mp4", 4097 * MB, "video/mp4").ok).toBe(false);
    expect(verifyStored("image", "image/png", 0, "image/png").ok).toBe(false);
    expect(verifyStored("image", "image/png", MB, "video/mp4").ok).toBe(false);
  });
});

describe("folder levels", () => {
  const p = [{ id: "a", parent_id: null }, { id: "b", parent_id: "a" }, { id: "c", parent_id: "b" }, { id: "d", parent_id: "a" }];
  it("folderDepth counts from the root", () => {
    expect(folderDepth(p, null)).toBe(0);
    expect(folderDepth(p, "a")).toBe(1);
    expect(folderDepth(p, "c")).toBe(3);
    expect(folderDepth(p, "x")).toBe(0);
    expect(folderDepth([{ id: "a", parent_id: "b" }, { id: "b", parent_id: "a" }], "a")).toBe(50); // a cycle does not hang
  });
  it("folderHeight counts the subfolders", () => {
    expect(folderHeight(p, "a")).toBe(3);
    expect(folderHeight(p, "c")).toBe(1);
    expect(folderDepth(p, "d") + folderHeight(p, "b") - 1 > MAX_FOLDER_DEPTH).toBe(false);
  });
});
