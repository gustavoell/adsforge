import { describe, expect, it } from "vitest";
import { contasEmEspera } from "../worker/ritmo";

describe("contasEmEspera", () => {
  it("devolve só as contas dentro do intervalo e tira do mapa as que já saíram", () => {
    const lastStart = new Map([["act_1", 9_500], ["act_2", 8_999], ["act_3", 9_000]]);
    expect(contasEmEspera(lastStart, 10_000, 1000)).toEqual(["act_1"]);
    expect([...lastStart.keys()]).toEqual(["act_1"]);
  });
});
