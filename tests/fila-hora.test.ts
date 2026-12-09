import { expect, it } from "vitest";

// máquina em São Paulo formataria certo mesmo sem timeZone no formatador: o fuso do processo vira UTC antes de carregar o módulo
process.env.TZ = "UTC";
const { horaSP } = await import("@/lib/fila");

it("hora da retomada no fuso de São Paulo, qualquer que seja o fuso da máquina", () => {
  expect(new Date("2026-11-22T17:05:00Z").getHours()).toBe(17);
  expect(horaSP("2026-11-22T17:05:00Z")).toBe("14:05");
  expect(horaSP("2026-11-23T02:30:00Z")).toBe("23:30");
});
