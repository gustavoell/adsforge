import { describe, expect, it } from "vitest";
import { downloadUrl } from "@/app/(app)/midia/media-card";

describe("downloadUrl", () => {
  it("appends the Storage download to the signed URL", () => {
    expect(downloadUrl("https://x.supabase.co/storage/v1/object/sign/media/a.png?token=t", "meu arquivo.png")).toBe("https://x.supabase.co/storage/v1/object/sign/media/a.png?token=t&download=meu%20arquivo.png");
    expect(downloadUrl("https://x/a.png", "a.png")).toBe("https://x/a.png?download=a.png");
  });
});
