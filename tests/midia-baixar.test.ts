import { describe, expect, it } from "vitest";
import { baixar } from "@/app/(app)/midia/cartao-midia";

describe("baixar", () => {
  it("acrescenta o download do Storage à URL assinada", () => {
    expect(baixar("https://x.supabase.co/storage/v1/object/sign/media/a.png?token=t", "meu arquivo.png")).toBe("https://x.supabase.co/storage/v1/object/sign/media/a.png?token=t&download=meu%20arquivo.png");
    expect(baixar("https://x/a.png", "a.png")).toBe("https://x/a.png?download=a.png");
  });
});
