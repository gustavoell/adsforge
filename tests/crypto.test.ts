import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";

describe("crypto", () => {
  it("round trip", () => {
    expect(decrypt(encrypt("abc"))).toBe("abc");
  });
  it("two encryptions of the same text differ", () => {
    expect(encrypt("abc")).not.toBe(encrypt("abc"));
  });
  it("iv.tag.data format", () => {
    expect(encrypt("abc").split(".")).toHaveLength(3);
  });
  it("tampered text throws", () => {
    const [iv, tag, data] = encrypt("abc").split(".");
    const bad = Buffer.from(data, "base64");
    bad[0] ^= 1;
    expect(() => decrypt(`${iv}.${tag}.${bad.toString("base64")}`)).toThrow();
  });
  it("wrong key throws", () => {
    expect(() => decrypt(encrypt("abc"), Buffer.alloc(32, 2))).toThrow();
  });
});
