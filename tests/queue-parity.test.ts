import { describe, expect, it } from "vitest";
import { errorKindOf } from "@/lib/bulk/queue";
import { friendlyError, inTab, summarizeItems } from "@/lib/queue";

describe("queue: parity with the reference", () => {
  it("Concluídos lists every finished job; Com Falha, the ones with a failed item", () => {
    expect(["done", "partial", "failed", "running", "canceled"].map((s) => inTab(s, "concluidos"))).toEqual([true, true, true, false, false]);
    expect(["done", "partial", "failed", "canceled"].map((s) => inTab(s, "falha"))).toEqual([false, true, true, false]);
    expect(inTab("failed", "falha", true)).toBe(false); // deleted only in the trash
    expect(inTab("publishing", "fila")).toBe(true);
  });
  it("counts the distinct pages of the job", () => {
    const r = (page_id: string | null) => ({ ad_account_id: "a", level: "ad", status: "done", error_kind: null, started_at: null, page_id });
    expect(summarizeItems([r("p1"), r("p2"), r("p1"), r(null)]).pages).toBe(2);
    expect(summarizeItems([]).pages).toBe(0);
  });
  it("error class: code/subcode, code, text and finally the kind", () => {
    expect(errorKindOf("invalid", 100, 1359207)).toBe("permissao"); // audience unavailable: User Permission → client_infra
    expect(errorKindOf("invalid", 100, 1359188)).toBe("pagamento");
    expect(errorKindOf("invalid", 100, 1885316)).toBe("conta_desativada");
    expect(errorKindOf("invalid", 100, 3858258)).toBe("infra");
    expect(errorKindOf("rate_limit", 80004, 2446079)).toBe("limite");
    expect(errorKindOf("auth", 190, 999)).toBe("conexao"); // subcode outside the table falls back to the code
    expect(errorKindOf("unknown", 294)).toBe("conta_desativada");
    expect(errorKindOf("invalid", 100, 1, "Your account has been disabled")).toBe("conta_desativada");
    expect(errorKindOf("invalid", 100, 1, "Ad set failed to create")).toBe("cascata");
    expect(errorKindOf("invalid", 100, 1885272, "policy")).toBe("outro"); // the table beats the text
    expect(errorKindOf("permission", undefined, undefined, "algo")).toBe("permissao");
    expect(errorKindOf("invalid", 100)).toBe("outro");
  });
  it("friendly text only for the known code", () => {
    expect(friendlyError(100, 1359207)).toMatch(/^Público personalizado indisponível/);
    expect([friendlyError(100, 1), friendlyError(null, 1359207), friendlyError(100)]).toEqual([undefined, undefined, undefined]);
  });
});
