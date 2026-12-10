import { describe, expect, it } from "vitest";
import { utcOffsetLabel } from "@/lib/tz";

describe("utcOffsetLabel", () => {
  const winter = new Date("2026-01-15T12:00:00Z");
  it("converts an IANA time zone to UTC±h", () => {
    expect(utcOffsetLabel("America/Sao_Paulo", winter)).toBe("UTC-3");
    expect(utcOffsetLabel("America/New_York", winter)).toBe("UTC-5");
    expect(utcOffsetLabel("Asia/Kolkata", winter)).toBe("UTC+5:30");
    expect(utcOffsetLabel("Etc/UTC", winter)).toBe("UTC");
  });
  it("empty or invalid becomes an empty string", () => {
    expect(utcOffsetLabel(null)).toBe("");
    expect(utcOffsetLabel("Nao/Existe")).toBe("");
  });
});
