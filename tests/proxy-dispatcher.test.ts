import http from "node:http";
import net from "node:net";
import { ProxyAgent } from "undici";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { graph, MetaError } from "@/lib/meta/client";
import { fecharDispatchersEmCache, ProxyError, testProxyTarget, withProxyFetch } from "@/lib/proxy/dispatcher";

const servers: Array<{ close: (cb?: () => void) => void }> = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await fecharDispatchersEmCache();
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

// Proxy HTTP CONNECT real com verificação de Basic Auth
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

// Proxy SOCKS5 mínimo (RFC 1928 + RFC 1929 user/pass + ATYP 0x03 hostname remoto)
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
          sock.write(Buffer.from([0x05, 0x02])); // exige username/password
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

describe("proxy dispatcher e anti-vazamento", () => {
  it("bloqueia SSRF contra IPs privados/loopback e hostnames que resolvem para rede interna", async () => {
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

  it("tunela HTTP com Basic auth sem fallback direto quando falha auth", async () => {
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

    // Senha errada -> deve falhar (407), nunca fazer fallback direto!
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

  it("tunela SOCKS5 enviando hostname verbatim (ATYP 0x03 = DNS remoto, zero DNS leak)", async () => {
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
    // ATYP 0x03 = domínio enviado ao proxy, nunca IP resolvido localmente
    expect(socks.seenAtypes).toEqual([0x03]);
    expect(socks.seenTargets).toEqual([`meta.teste.local:${target.port}`]);
  });

  it("bloqueia SOCKS4 quando requireRemoteDns está ativo e nunca faz fallback quando proxy cai", async () => {
    const target = await startTargetHttpServer();
    await expect(
      withProxyFetch(
        { target: { protocol: "socks4", host: "127.0.0.1", port: 1080 }, requireRemoteDns: true },
        async (pFetch) => pFetch(`http://127.0.0.1:${target.port}/ok`),
        { allowPrivateHostForTests: true },
      ),
    ).rejects.toMatchObject({ name: "ProxyError", kind: "blocked" });

    // Proxy desligado numa porta fechada -> erro garantido, sem fallback para conexão direta ao target
    await expect(
      withProxyFetch(
        { target: { protocol: "http", host: "127.0.0.1", port: 1 }, requireRemoteDns: true },
        async (pFetch) => pFetch(`http://127.0.0.1:${target.port}/ok`),
        { allowPrivateHostForTests: true },
      ),
    ).rejects.toThrow();
  });

  it("graph() bloqueado por anti-vazamento rejeita imediatamente sem tocar na rede", async () => {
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

describe("cache de dispatcher por proxy", () => {
  const cfg = (port: number, password = "p1") =>
    ({ target: { protocol: "http" as const, host: "127.0.0.1", port, username: "u1", password }, requireRemoteDns: true });
  const pedir = (port: number, alvo: number, password?: string) =>
    withProxyFetch(cfg(port, password), async (f) => (await f(`http://127.0.0.1:${alvo}/ok`)).json(), { allowPrivateHostForTests: true });

  it("mesma configuração reaproveita o túnel; outra senha abre dispatcher novo", async () => {
    const alvo = await startTargetHttpServer();
    const proxy = await startHttpConnectProxy();
    await pedir(proxy.port, alvo.port);
    await new Promise((r) => setImmediate(r)); // o undici devolve o socket ao pool num tique depois da resposta
    await pedir(proxy.port, alvo.port);
    expect(proxy.seenHosts).toHaveLength(1);
    await pedir(proxy.port, alvo.port, "outra");
    expect(proxy.seenHosts).toHaveLength(2);
  });

  it("fecha o dispatcher depois de 60 s ocioso", async () => {
    const close = vi.spyOn(ProxyAgent.prototype, "close");
    const alvo = await startTargetHttpServer();
    const proxy = await startHttpConnectProxy();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await pedir(proxy.port, alvo.port);
    await vi.advanceTimersByTimeAsync(59_000);
    expect(close).not.toHaveBeenCalled();
    await pedir(proxy.port, alvo.port); // uso renova o prazo
    await vi.advanceTimersByTimeAsync(59_000);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    // close() sem callback chama a si mesmo com callback: conta instâncias, não chamadas
    expect(new Set(close.mock.contexts).size).toBe(1);
  });

  it("em uso contínuo, troca o dispatcher depois de 10 min (o proxy volta a ser resolvido e checado)", async () => {
    const close = vi.spyOn(ProxyAgent.prototype, "close");
    const alvo = await startTargetHttpServer();
    const proxy = await startHttpConnectProxy();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    await pedir(proxy.port, alvo.port);
    for (let t = 0; t < 20; t++) {
      await vi.advanceTimersByTimeAsync(30_000);
      await pedir(proxy.port, alvo.port);
    }
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    await pedir(proxy.port, alvo.port);
    expect(new Set(close.mock.contexts).size).toBe(1);
  });

  it("proxy bloqueado pela checagem anti-SSRF não fica em cache", async () => {
    for (let i = 0; i < 2; i++) {
      await expect(
        withProxyFetch({ target: { protocol: "http", host: "10.0.0.5", port: 8080 }, requireRemoteDns: true }, async (f) => f("https://example.com")),
      ).rejects.toMatchObject({ name: "ProxyError", kind: "blocked" });
    }
  });
});
