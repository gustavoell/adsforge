import { expect, it } from "vitest";

// a machine in São Paulo would format correctly even without timeZone in the formatter: the process timezone becomes UTC before loading the module
process.env.TZ = "UTC";
const { spTime } = await import("@/lib/queue");

it("resume time in the São Paulo timezone, whatever the machine timezone", () => {
  expect(new Date("2026-11-22T17:05:00Z").getHours()).toBe(17);
  expect(spTime("2026-11-22T17:05:00Z")).toBe("14:05");
  expect(spTime("2026-11-23T02:30:00Z")).toBe("23:30");
});
