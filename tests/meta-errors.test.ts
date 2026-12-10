import { describe, expect, it } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { missingPermissions, metaErrorMessage } from "@/lib/meta/errors";

const meta = (kind: MetaError["kind"], raw: string) => new MetaError("x", 1, kind, raw, undefined, undefined, raw);

describe("metaErrorMessage", () => {
  it("translates the raw Meta text by kind", () => {
    expect(metaErrorMessage(meta("auth", "Invalid OAuth access token"))).toMatch(/^Token expirado/);
    expect(metaErrorMessage(meta("rate_limit", "User request limit reached"))).toMatch(/pausa/);
    expect(metaErrorMessage(meta("invalid", "Invalid appsecret_proof provided in the API argument"))).toMatch(/outro app/);
  });
  it("keeps our own message (without Meta text) and uses the fallback outside Meta", () => {
    expect(metaErrorMessage(new MetaError("x", 0, "permission", "Faltam permissões no token: ads_read."))).toBe("Faltam permissões no token: ads_read.");
    expect(metaErrorMessage(new Error("boom"), "padrão")).toBe("padrão");
  });
});

describe("missingPermissions", () => {
  it("lists the required permissions that are missing", () => {
    expect(missingPermissions(["ads_read", "ads_management", "business_management", "pages_show_list"])).toEqual(["catalog_management", "pages_read_engagement"]);
  });
});
