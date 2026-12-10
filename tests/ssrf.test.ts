import { describe, expect, it } from "vitest";
import { isPublicAddress } from "@/lib/ssrf";

describe("isPublicAddress", () => {
  it.each(["8.8.8.8", "1.1.1.1", "142.250.80.46", "172.15.0.1", "172.32.0.1", "100.63.0.1", "2606:4700:4700::1111", "2001:4860:4860::8888"])("public: %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });
  it.each([
    "127.0.0.1", "127.8.8.8", "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "169.254.169.254", "100.64.0.1", "100.127.255.255", "198.18.0.1", "224.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "2001:db8::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:10.0.0.1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1",
    "não é ip", "999.1.1.1", "",
  ])("blocked: %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
  it("a public v4-mapped address passes", () => {
    expect(isPublicAddress("::ffff:8.8.8.8")).toBe(true);
  });
});
