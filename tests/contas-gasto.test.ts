import { describe, expect, it } from "vitest";
import { compacto, gastoDoDia, moedaInteira as fmt } from "@/app/(app)/contas/gasto";

describe("gastoDoDia", () => {
  const agora = new Date("2026-12-01T12:00:00Z"); // 09:00 em São Paulo, 21:00 em Tóquio
  it("lido hoje no fuso da conta: mostra", () => {
    expect(gastoDoDia(1234, "2026-12-01T04:00:00Z", "America/Sao_Paulo", agora)).toBe(1234); // 01:00 SP de hoje
  });
  it("lido ontem no fuso da conta: some", () => {
    expect(gastoDoDia(1234, "2026-12-01T02:00:00Z", "America/Sao_Paulo", agora)).toBeNull(); // 23:00 SP de ontem
    expect(gastoDoDia(1234, "2026-11-30T14:00:00Z", "Asia/Tokyo", agora)).toBeNull(); // 23:00 de 30/11 em Tóquio
  });
  it("sem valor, sem leitura ou fuso inválido (cai em UTC)", () => {
    expect(gastoDoDia(null, "2026-12-01T10:00:00Z", "UTC", agora)).toBeNull();
    expect(gastoDoDia(5, null, "UTC", agora)).toBeNull();
    expect(gastoDoDia(5, "2026-12-01T00:30:00Z", "Fuso/Invalido", agora)).toBe(5);
  });
});

describe("moedaInteira", () => {
  const moedaInteira = (m: number | null, c: string | null) => fmt(m, c).replace(/\s/g, " "); // Intl usa espaço não separável
  it("sem casas decimais na moeda da conta", () => {
    expect(moedaInteira(23249, "USD")).toBe("US$ 232");
    expect(moedaInteira(0, "BRL")).toBe("R$ 0");
    expect(moedaInteira(492400, "USD")).toBe("US$ 4.924");
    expect(moedaInteira(500, "JPY")).toMatch(/500/);
    expect(moedaInteira(null, "BRL")).toBe("—");
  });
});

describe("compacto", () => {
  it("K e M como a referência", () => {
    expect([0, 999, 1000, 4321, 999_949, 1_234_567, 2_000_000].map(compacto)).toEqual(["0", "999", "1K", "4.3K", "999.9K", "1.2M", "2M"]);
  });
});
