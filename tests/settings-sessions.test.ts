import { describe, expect, it } from "vitest";
import { parseDevice, missingMigration } from "@/app/(app)/configuracoes/sessions";

describe("Active Sessions", () => {
  it("reads browser and OS from user_agent (Edge before Chrome, Chrome before Safari)", () => {
    expect(parseDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0")).toEqual({ browser: "Edge", os: "Windows", mobile: false });
    expect(parseDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15")).toEqual({ browser: "Safari", os: "macOS", mobile: false });
    expect(parseDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")).toEqual({ browser: "Chrome", os: "Android", mobile: true });
    expect(parseDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1")).toMatchObject({ browser: "Chrome", os: "iOS", mobile: true });
    expect(parseDevice(null)).toEqual({ browser: "Navegador desconhecido", os: "sistema desconhecido", mobile: false });
  });
  it("recognizes the missing function (migration 0021 not applied)", () => {
    expect(missingMigration({ code: "PGRST202" })).toBe(true);
    expect(missingMigration({ code: "42883" })).toBe(true);
    expect(missingMigration({ code: "42501" })).toBe(false);
    expect(missingMigration(null)).toBe(false);
  });
});
