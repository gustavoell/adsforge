import { describe, expect, it } from "vitest";
import { confirmTarget, parseConfirm } from "@/lib/auth/confirm";

const q = (s: string) => new URLSearchParams(s);

describe("parseConfirm", () => {
  it("accepts invite and recovery", () => {
    expect(parseConfirm(q("token_hash=abc&type=invite"))).toEqual({ tokenHash: "abc", type: "invite" });
    expect(parseConfirm(q("token_hash=abc&type=recovery"))?.type).toBe("recovery");
    expect(parseConfirm(q("token_hash=abc&type=email_change"))?.type).toBe("email_change");
  });
  it("rejects an unknown type or a missing token", () => {
    expect(parseConfirm(q("token_hash=abc&type=magiclink"))).toBeNull();
    expect(parseConfirm(q("type=invite"))).toBeNull();
  });
  it("destination", () => {
    expect(confirmTarget(true)).toBe("/definir-senha");
    expect(confirmTarget(false)).toBe("/definir-senha?erro=link");
    expect(confirmTarget(true, "email_change")).toBe("/configuracoes?aba=conta");
    expect(confirmTarget(false, "email_change")).toBe("/configuracoes?aba=conta&erro=link");
  });
});
