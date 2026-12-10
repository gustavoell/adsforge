import { describe, expect, it } from "vitest";
import { errorText } from "@/app/(app)/conexoes/errors";
import { TUTORIAL_REQUIRED_PERMISSIONS, TUTORIAL_STEPS, TUTORIAL_PERMISSIONS, linkParts, validStep, pct, canProceed } from "@/app/(app)/conexoes/tutorial-steps";
import { REQUIRED_PERMISSIONS } from "@/lib/meta/errors";

describe("connection tutorial", () => {
  it("reference percentages per step and branch", () => {
    expect([0, 1, 2].map((i) => pct(null, i))).toEqual([0, 7, 13]); // welcome, proxy, choice
    expect(TUTORIAL_STEPS.system_user.map((_, i) => pct("system_user", i + 3))).toEqual([20, 29, 33, 41, 50, 58, 66, 74, 87]);
    expect(TUTORIAL_STEPS.app.map((_, i) => pct("app", i + 3))).toEqual([20, 31, 43, 54, 66, 83]);
  });
  it("only proceeds with every box checked", () => {
    const p = TUTORIAL_STEPS.system_user[4]; // publish: 2 boxes
    expect(canProceed(p, new Set(["publicar:0"]))).toBe(false);
    expect(canProceed(p, new Set(["publicar:0", "publicar:1"]))).toBe(true);
    expect(canProceed(TUTORIAL_STEPS.system_user.at(-1), new Set())).toBe(true); // the final step has no boxes
  });
  it("permissions: the 6 required ones are the ones registration requires, and the system user lists 14", () => {
    expect(TUTORIAL_REQUIRED_PERMISSIONS).toEqual([...REQUIRED_PERMISSIONS]);
    expect(TUTORIAL_PERMISSIONS).toHaveLength(14);
    expect(new Set(TUTORIAL_PERMISSIONS).size).toBe(14);
  });
  it("progress saved by another version does not go past the last step", () => {
    expect(validStep("app", 20)).toBe(TUTORIAL_STEPS.app.length + 2); // last step of the branch
    expect(pct("app", validStep("app", 20))).toBe(83);
    expect(validStep(null, 5)).toBe(2);
    expect(validStep("system_user", -3)).toBe(0);
  });
  it("[text](url) becomes a link; the rest stays text", () => {
    expect(linkParts("Abra a [página](https://developers.facebook.com/x) e siga.")).toEqual(["Abra a ", { label: "página", href: "https://developers.facebook.com/x" }, " e siga."]);
    expect(linkParts("[a](javascript:alert(1))")).toEqual(["[a](javascript:alert(1))"]); // only https becomes a link
  });
  it("?erro= only accepts known codes", () => {
    expect(errorText("sync")).toMatch(/sincronização falhou/);
    expect(errorText("Clique aqui e ganhe")).toBeUndefined();
    expect(errorText("toString")).toBeUndefined();
  });
});
