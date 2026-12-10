import { describe, expect, it } from "vitest";
import { encrypt } from "@/lib/crypto";
import { appSecretOf } from "@/lib/meta/app-secret";

describe("appSecretOf", () => {
  it("system user with a stored secret (assisted creation) uses the app secret", () => {
    expect(appSecretOf({ kind: "system_user", app_id: "outro", app_secret_enc: encrypt("s3gredo") })).toBe("s3gredo");
  });
  it("system user from another app without a secret goes without proof; from our app it uses the env one", () => {
    expect(appSecretOf({ kind: "system_user", app_id: "outro" })).toBe("");
    expect(appSecretOf({ kind: "system_user", app_id: process.env.META_APP_ID })).toBeUndefined();
  });
});
