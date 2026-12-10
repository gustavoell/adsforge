import { describe, expect, it } from "vitest";
import { accountsInCooldown } from "../worker/pace";

describe("accountsInCooldown", () => {
  it("returns only the accounts within the interval and removes from the map those that already left", () => {
    const lastStart = new Map([["act_1", 9_500], ["act_2", 8_999], ["act_3", 9_000]]);
    expect(accountsInCooldown(lastStart, 10_000, 1000)).toEqual(["act_1"]);
    expect([...lastStart.keys()]).toEqual(["act_1"]);
  });
});
