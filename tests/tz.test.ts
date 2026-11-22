import { describe, expect, it } from "vitest";
import { utcOffsetLabel } from "@/lib/tz";

describe("utcOffsetLabel", () => {
  const inverno = new Date("2026-01-15T12:00:00Z");
  it("converte fuso IANA em UTC±h", () => {
    expect(utcOffsetLabel("America/Sao_Paulo", inverno)).toBe("UTC-3");
    expect(utcOffsetLabel("America/New_York", inverno)).toBe("UTC-5");
    expect(utcOffsetLabel("Asia/Kolkata", inverno)).toBe("UTC+5:30");
    expect(utcOffsetLabel("Etc/UTC", inverno)).toBe("UTC");
  });
  it("vazio ou inválido vira texto vazio", () => {
    expect(utcOffsetLabel(null)).toBe("");
    expect(utcOffsetLabel("Nao/Existe")).toBe("");
  });
});
