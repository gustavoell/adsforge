import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service",
  META_APP_ID: "123",
  META_APP_SECRET: "secret",
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  APP_URL: "http://localhost:3000",
};

describe("parseEnv", () => {
  it("devolve o objeto válido", () => {
    expect(parseEnv(valid).META_APP_ID).toBe("123");
  });
  it("META_LOGIN_CONFIG_ID vazio vira undefined", () => {
    expect(parseEnv({ ...valid, META_LOGIN_CONFIG_ID: "" }).META_LOGIN_CONFIG_ID).toBeUndefined();
    expect(parseEnv({ ...valid, META_LOGIN_CONFIG_ID: "9" }).META_LOGIN_CONFIG_ID).toBe("9");
  });
  it("lança erro citando ENCRYPTION_KEY quando ausente", () => {
    const rest: Record<string, string | undefined> = { ...valid };
    delete rest.ENCRYPTION_KEY;
    expect(() => parseEnv(rest)).toThrow(/ENCRYPTION_KEY/);
  });
  it("lança erro se ENCRYPTION_KEY não tem 32 bytes", () => {
    const bad = { ...valid, ENCRYPTION_KEY: Buffer.alloc(16).toString("base64") };
    expect(() => parseEnv(bad)).toThrow(/ENCRYPTION_KEY/);
  });
});
