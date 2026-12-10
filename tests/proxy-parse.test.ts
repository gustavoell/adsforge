import { describe, expect, it } from "vitest";
import { maskHost, normalizeCountry, parseProxyString, validateProxyInput } from "@/lib/proxy/parse";

describe("parseProxyString", () => {
  it("parses HTTP, HTTPS, SOCKS4/4A and SOCKS5/5H URLs with encoded auth", () => {
    expect(parseProxyString("http://alice:p%40ss@proxy.us.com:8080")).toEqual({
      ok: true,
      data: { protocol: "http", host: "proxy.us.com", port: 8080, username: "alice", password: "p@ss" },
    });
    expect(parseProxyString("https://proxy.eu.com:8443")).toEqual({
      ok: true,
      data: { protocol: "https", host: "proxy.eu.com", port: 8443 },
    });
    expect(parseProxyString("socks5h://user1:sec:ret@198.51.100.2:1080")).toEqual({
      ok: true,
      data: { protocol: "socks5", host: "198.51.100.2", port: 1080, username: "user1", password: "sec:ret" },
    });
    expect(parseProxyString("socks4a://ident1@198.51.100.3:1080")).toEqual({
      ok: true,
      data: { protocol: "socks4", host: "198.51.100.3", port: 1080, username: "ident1" },
    });
  });

  it("parses host:port, host:port:user:pass, user:pass@host:port and IPv6", () => {
    expect(parseProxyString("198.51.100.10:3128")).toEqual({
      ok: true,
      data: { host: "198.51.100.10", port: 3128 },
    });
    expect(parseProxyString("198.51.100.10:1080:usr:p:w:d")).toEqual({
      ok: true,
      data: { host: "198.51.100.10", port: 1080, username: "usr", password: "p:w:d" },
    });
    expect(parseProxyString("usr:pwd@gw.provedor.net:9000")).toEqual({
      ok: true,
      data: { host: "gw.provedor.net", port: 9000, username: "usr", password: "pwd" },
    });
    expect(parseProxyString("[2001:db8::1]:1080:u:p")).toEqual({
      ok: true,
      data: { host: "2001:db8::1", port: 1080, username: "u", password: "p" },
    });
  });

  it("rejects invalid input, an unknown protocol or a missing port", () => {
    expect(parseProxyString("")).toMatchObject({ ok: false });
    expect(parseProxyString("ftp://1.2.3.4:21")).toMatchObject({ ok: false });
    expect(parseProxyString("http://1.2.3.4")).toMatchObject({ ok: false });
    expect(parseProxyString("1.2.3.4:99999")).toMatchObject({ ok: false });
    expect(parseProxyString("1.2.3.4:8080\n5.6.7.8:8080")).toMatchObject({ ok: false });
  });
});

describe("validateProxyInput and helpers", () => {
  it("normalizes country and host and rejects a password on SOCKS4", () => {
    expect(normalizeCountry("us")).toBe("US");
    expect(normalizeCountry("usa")).toBeNull();
    expect(
      validateProxyInput({ protocol: "socks5", host: " [2001:4860:4860::8888] ", port: "1080", country: "us" }),
    ).toEqual({
      ok: true,
      data: { protocol: "socks5", host: "2001:4860:4860::8888", port: 1080, username: null, password: null, country: "US" },
    });
    expect(
      validateProxyInput({ protocol: "socks4", host: "198.51.100.1", port: 1080, username: "u", password: "secret" }),
    ).toMatchObject({ ok: false });
    expect(validateProxyInput({ protocol: "http", host: "198.51.100.1", port: 8080, country: "BRA" })).toMatchObject({ ok: false });
    expect(maskHost("198.51.100.10")).toBe("198.51.•••");
  });
});
