import http from "node:http";
import net from "node:net";
import { ProxyAgent } from "undici";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { graph, MetaError } from "@/lib/meta/client";
import { closeCachedDispatchers, ProxyError, testProxyTarget, withProxyFetch } from "@/lib/proxy/dispatcher";

const servers: Array<{ close: (cb?: () => void) => void }> = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await closeCachedDispatchers();
});
afterAll(async () => {
  await Promise.all(servers.map((s) => new Promise<void>((r) => s.close(() => r()))));
});

function startTargetHttpServer() {
  return new Promise<{ port: number }>((resolve) => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, path: req.url, ip: "203.0.113.77", country: "US" }));
    });
    srv.listen(0, "127.0.0.1", () => {
      servers.push(srv);
      resolve({ port: (srv.address() as net.AddressInfo).port });
    });
  });
}

// Real HTTP CONNECT proxy with Basic Auth check
function startHttpConnectProxy(expectedAuth?: string) {
  return new Promise<{ port: number; seenHosts: string[] }>((resolve) => {
    const seenHosts: string[] = [];
    const srv = http.createServer((_req, res) => {
      res.writeHead(405).end();
    });
    srv.on("connect", (req, clientSocket, head) => {
      if (expectedAuth && req.headers["proxy-authorization"] !== expectedAuth) {
        clientSocket.write("HTTP/1.1 407 Proxy Authentication Required\r\n\r\n");
        clientSocket.destroy();
        return;
      }
      seenHosts.push(req.url ?? "");
      const [host, portStr] = (req.url ?? "").split(":");
      const upstream = net.connect(Number(portStr), host, () => {
        clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
      upstream.on("error", () => clientSocket.destroy());
    });
    srv.listen(0, "127.0.0.1", () => {
      servers.push(srv);
      resolve({ port: (srv.address() as net.AddressInfo).port, seenHosts });
    });
  });
}

// Minimal SOCKS5 proxy (RFC 1928 + RFC 1929 user/pass + ATYP 0x03 remote hostname)
function startSocks5Proxy(expectedUser: string, expectedPass: string) {
  return new Promise<{ port: number; seenAtypes: number[]; seenTargets: string[] }>((resolve) => {
    const seenAtypes: number[] = [];
    const seenTargets: string[] = [];
    const srv = net.createServer((sock) => {
      let stage: "greeting" | "auth" | "request" | "tunnel" = "greeting";
      let buf = Buffer.alloc(0);
      sock.on("data", (chunk) => {
        if (stage === "tunnel") return;
        buf = Buffer.concat([buf, chunk]);
        if (stage === "greeting") {
          if (buf.length < 2) return;
          const nMethods = buf[1];
          if (buf.length < 2 + nMethods) return;
          buf = buf.subarray(2 + nMethods);
          stage = "auth";
          sock.write(Buffer.from([0x05, 0x02])); // requires username/password
        }
        if (stage === "auth") {
          if (buf.length < 2) return;
          const uLen = buf[1];
          if (buf.length < 2 + uLen + 1) return;
          const pLen = buf[2 + uLen];
          if (buf.length < 3 + uLen + pLen) return;
          const user = buf.subarray(2, 2 + uLen).toString("utf8");
          const pass = buf.subarray(3 + uLen, 3 + uLen + pLen).toString("utf8");
          buf = buf.subarray(3 + uLen + pLen);
          if (user !== expectedUser || pass !== expectedPass) {
            sock.write(Buffer.from([0x01, 0x01]));
            sock.destroy();
            return;
          }
          stage = "request";
          sock.write(Buffer.from([0x01, 0x00]));
        }
        if (stage === "request") {
          if (buf.length < 4) return;
          const atyp = buf[3];
          seenAtypes.push(atyp);
          let host = "";
          let offset = 4;
          if (atyp === 0x01) {
            if (buf.length < 10) return;
            host = `${buf[4]}.${buf[5]}.${buf[6]}.${buf[7]}`;
            offset = 8;
          } else if (atyp === 0x03) {
            const len = buf[4];
            if (buf.length < 5 + len + 2) return;
            host = buf.subarray(5, 5 + len).toString("utf8");
            offset = 5 + len;
          } else {
            sock.destroy();
            return;
          }
          const port = buf.readUInt16BE(offset);
          const rest = buf.subarray(offset + 2);
          seenTargets.push(`${host}:${port}`);
          stage = "tunnel";
          const targetHost = host === "meta.teste.local" ? "127.0.0.1" : host;
          const upstream = net.connect(port, targetHost, () => {
            sock.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
            if (rest.length) upstream.write(rest);
            sock.pipe(upstream);
            upstream.pipe(sock);
          });
          upstream.on("error", () => sock.destroy());
        }
      });
    });
    srv.listen(0, "127.0.0.1", () => {
      servers.push(srv);
      resolve({ port: (srv.address() as net.AddressInfo).port, seenAtypes, seenTargets });
    });
  });
}

describe("proxy dispatcher and leak protection", () => {
  it("blocks SSRF against private/loopback IPs and hostnames that resolve to the internal network", async () => {
    for (const host of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "::1"]) {
      await expect(
        withProxyFetch({ target: { protocol: "http", host, port: 8080 }, requireRemoteDns: true }, async (f) => f("https://example.com")),
      ).rejects.toMatchObject({ name: "ProxyError", kind: "blocked" });
    }
    const fakeLookup = ((_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) =>
      cb(null, [{ address: "10.10.0.1", family: 4 }])) as unknown as NonNullable<Parameters<typeof withProxyFetch>[2]>["lookup"];

    await expect(
      withProxyFetch(
        { target: { protocol: "socks5", host: "interno.empresa.local", port: 1080 }, requireRemoteDns: true },
        async (f) => f("https://example.com"),
        { lookup: fakeLookup },
      ),
    ).rejects.toBeInstanceOf(ProxyError);
  });

  it("tunnels HTTP with Basic auth, with no direct fallback when auth fails", async () => {
    const target = await startTargetHttpServer();
    const expected = `Basic ${Buffer.from("u1:p1").toString("base64")}`;
    const proxy = await startHttpConnectProxy(expected);

    const res = await testProxyTarget(
      { protocol: "http", host: "127.0.0.1", port: proxy.port, username: "u1", password: "p1" },
      {
        deps: { allowPrivateHostForTests: true },
        checkUrl: `http://127.0.0.1:${target.port}/ip`,
        metaUrl: `http://127.0.0.1:${target.port}/me`,
      },
    );
    expect(res).toMatchObject({ ok: true, ip: "203.0.113.77", country: "US", metaReachable: true });

    // Wrong password -> must fail (407), never fall back to a direct connection!
    const bad = await testProxyTarget(
      { protocol: "http", host: "127.0.0.1", port: proxy.port, username: "u1", password: "errada" },
      {
        deps: { allowPrivateHostForTests: true },
        checkUrl: `http://127.0.0.1:${target.port}/ip`,
        metaUrl: `http://127.0.0.1:${target.port}/me`,
      },
    );
    expect(bad).toMatchObject({ ok: false });
  });

  it("tunnels SOCKS5 sending the hostname verbatim (ATYP 0x03 = remote DNS, zero DNS leak)", async () => {
    const target = await startTargetHttpServer();
    const socks = await startSocks5Proxy("suser", "spass");

    const data = await withProxyFetch(
      { target: { protocol: "socks5", host: "127.0.0.1", port: socks.port, username: "suser", password: "spass" }, requireRemoteDns: true },
      async (pFetch) => {
        const r = await pFetch(`http://meta.teste.local:${target.port}/v27.0/me`);
        return r.json() as Promise<{ ok: boolean; path: string }>;
      },
      { allowPrivateHostForTests: true },
    );
    expect(data).toMatchObject({ ok: true, path: "/v27.0/me" });
    // ATYP 0x03 = domain sent to the proxy, never an IP resolved locally
    expect(socks.seenAtypes).toEqual([0x03]);
    expect(socks.seenTargets).toEqual([`meta.teste.local:${target.port}`]);
  });

  it("blocks SOCKS4 when requireRemoteDns is on and never falls back when the proxy goes down", async () => {
    const target = await startTargetHttpServer();
    await expect(
      withProxyFetch(
        { target: { protocol: "socks4", host: "127.0.0.1", port: 1080 }, requireRemoteDns: true },
        async (pFetch) => pFetch(`http://127.0.0.1:${target.port}/ok`),
        { allowPrivateHostForTests: true },
      ),
    ).rejects.toMatchObject({ name: "ProxyError", kind: "blocked" });

    // Proxy down on a closed port -> guaranteed error, no fallback to a direct connection to the target
    await expect(
      withProxyFetch(
        { target: { protocol: "http", host: "127.0.0.1", port: 1 }, requireRemoteDns: true },
        async (pFetch) => pFetch(`http://127.0.0.1:${target.port}/ok`),
        { allowPrivateHostForTests: true },
      ),
    ).rejects.toThrow();
  });

  it("graph() blocked by leak protection rejects immediately without touching the network", async () => {
    const fetchImpl = vi.fn();
    const err = await graph("tok", "me", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      proxy: { blocked: "Chamada bloqueada para evitar vazamento de IP." },
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MetaError);
    expect((err as MetaError).kind).toBe("invalid");
    expect((err as MetaError).userMessage).toContain("vazamento de IP");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("per-proxy dispatcher cache", () => {
  const cfg = (port: number, password = "p1") =>
    ({ target: { protocol: "http" as const, host: "127.0.0.1", port, username: "u1", password }, requireRemoteDns: true });
  const request = (port: number, target: number, password?: string) =>
    withProxyFetch(cfg(port, password), async (f) => (await f(`http://127.0.0.1:${target}/ok`)).json(), { allowPrivateHostForTests: true });

  it("same config reuses the tunnel; a different password opens a new dispatcher", async () => {
    const target = await startTargetHttpServer();
    const proxy = await startHttpConnectProxy();
    await request(proxy.port, target.port);
    await new Promise((r) => setImmediate(r)); // undici returns the socket to the pool one tick after the response
    await request(proxy.port, target.port);
    expect(proxy.seenHosts).toHaveLength(1);
    await request(proxy.port, target.port, "outra");
    expect(proxy.seenHosts).toHaveLength(2);
  });

  it("closes the dispatcher after 60 s idle", async () => {
    const close = vi.spyOn(ProxyAgent.prototype, "close");
    const target = await startTargetHttpServer();
    const proxy = await startHttpConnectProxy();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await request(proxy.port, target.port);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(close).not.toHaveBeenCalled();
    await request(proxy.port, target.port); // use renews the deadline
    await vi.advanceTimersByTimeAsync(59_000);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    // close() without a callback calls itself with one: count instances, not calls
    expect(new Set(close.mock.contexts).size).toBe(1);
  });

  it("under continuous use, replaces the dispatcher after 10 min (the proxy is resolved and checked again)", async () => {
    const close = vi.spyOn(ProxyAgent.prototype, "close");
    const target = await startTargetHttpServer();
    const proxy = await startHttpConnectProxy();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    await request(proxy.port, target.port);
    for (let t = 0; t < 20; t++) {
      await vi.advanceTimersByTimeAsync(30_000);
      await request(proxy.port, target.port);
    }
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    await request(proxy.port, target.port);
    expect(new Set(close.mock.contexts).size).toBe(1);
  });

  it("a proxy blocked by the anti-SSRF check is not cached", async () => {
    for (let i = 0; i < 2; i++) {
      await expect(
        withProxyFetch({ target: { protocol: "http", host: "10.0.0.5", port: 8080 }, requireRemoteDns: true }, async (f) => f("https://example.com")),
      ).rejects.toMatchObject({ name: "ProxyError", kind: "blocked" });
    }
  });
});
