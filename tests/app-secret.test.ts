import { describe, expect, it } from "vitest";
import { encrypt } from "@/lib/crypto";
import { appSecretOf } from "@/lib/meta/app-secret";

describe("appSecretOf", () => {
  it("usuário do sistema com segredo guardado (criação assistida) usa o segredo do app", () => {
    expect(appSecretOf({ kind: "system_user", app_id: "outro", app_secret_enc: encrypt("s3gredo") })).toBe("s3gredo");
  });
  it("usuário do sistema de outro app sem segredo vai sem proof; do nosso app usa o do env", () => {
    expect(appSecretOf({ kind: "system_user", app_id: "outro" })).toBe("");
    expect(appSecretOf({ kind: "system_user", app_id: process.env.META_APP_ID })).toBeUndefined();
  });
});
