import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";

describe("crypto", () => {
  it("ida e volta", () => {
    expect(decrypt(encrypt("abc"))).toBe("abc");
  });
  it("duas cifragens do mesmo texto diferem", () => {
    expect(encrypt("abc")).not.toBe(encrypt("abc"));
  });
  it("formato iv.tag.data", () => {
    expect(encrypt("abc").split(".")).toHaveLength(3);
  });
  it("texto adulterado lança erro", () => {
    const [iv, tag, data] = encrypt("abc").split(".");
    const bad = Buffer.from(data, "base64");
    bad[0] ^= 1;
    expect(() => decrypt(`${iv}.${tag}.${bad.toString("base64")}`)).toThrow();
  });
  it("chave errada lança erro", () => {
    expect(() => decrypt(encrypt("abc"), Buffer.alloc(32, 2))).toThrow();
  });
});
