import { describe, expect, it } from "vitest";
import { driveDownloadUrl } from "@/lib/drive";

const ID = "1AbC_dEf-123";
const OUT = `https://drive.google.com/uc?export=download&id=${ID}`;

describe("driveDownloadUrl", () => {
  it("link /file/d/<id>/view", () => {
    expect(driveDownloadUrl(`https://drive.google.com/file/d/${ID}/view?usp=sharing`)).toBe(OUT);
  });
  it("link open?id=<id>", () => {
    expect(driveDownloadUrl(`https://drive.google.com/open?id=${ID}`)).toBe(OUT);
  });
  it("folder, text and other hosts become null", () => {
    expect(driveDownloadUrl(`https://drive.google.com/drive/folders/${ID}`)).toBeNull();
    expect(driveDownloadUrl("qualquer coisa")).toBeNull();
    expect(driveDownloadUrl(`https://evil.com/file/d/${ID}/view`)).toBeNull();
  });
});
