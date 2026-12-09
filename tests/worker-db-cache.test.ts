import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// PostgREST falso só com o que getAccount e as marcações de app leem/gravam; conta as leituras por tabela.
// worker_conta imita a versão da 0029: conexão, apps (sem last_used_at/last_error) e configuração de proxy
const banco = vi.hoisted(() => ({
  tabelas: {} as Record<string, Record<string, unknown>[]>,
  leituras: {} as Record<string, number>,
  rpc: [] as { fn: string; args: unknown }[],
  antesDeLerApps: null as null | (() => Promise<void>),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: (fn: string, args: Record<string, unknown>) => {
      banco.rpc.push({ fn, args });
      if (fn !== "worker_conta") return Promise.resolve({ data: [{ job_id: "J1" }, { job_id: "J2" }], error: null });
      const t = banco.tabelas;
      const a = t.ad_accounts.find((r) => r.id === args.p_account)!;
      const apps = t.connection_apps.filter((x) => x.connection_id === a.connection_id).map((x) => ({ ...x, last_used_at: undefined, last_error: undefined }));
      const versao = JSON.stringify([t.connections.find((c) => c.id === a.connection_id), apps, t.proxy_settings]);
      return { single: async () => ({ data: { fb_account_id: a.fb_account_id, connection_id: a.connection_id, versao }, error: null }) };
    },
    from: (tabela: string) => {
      const filtros: [string, unknown][] = [];
      let patch: Record<string, unknown> | null = null;
      const linhas = () => (banco.tabelas[tabela] ?? []).filter((r) => filtros.every(([c, v]) => r[c] === v));
      const ler = async () => {
        banco.leituras[tabela] = (banco.leituras[tabela] ?? 0) + 1;
        if (tabela === "connection_apps") await banco.antesDeLerApps?.();
        return linhas().map((r) => ({ ...r }));
      };
      const b = {
        select: () => b,
        update: (p: Record<string, unknown>) => { patch = p; return b; },
        eq: (c: string, v: unknown) => { filtros.push([c, v]); return b; },
        order: async () => ({ data: await ler(), error: null }),
        single: async () => ({ data: (await ler())[0], error: null }),
        maybeSingle: async () => ({ data: (await ler())[0] ?? null, error: null }),
        then: (ok: (r: unknown) => void) => {
          linhas().forEach((r) => Object.assign(r, patch));
          return ok({ data: null, error: null });
        },
      };
      return b;
    },
  }),
}));

const T0 = Date.parse("2026-12-01T12:00:00Z");
async function carregar() {
  vi.resetModules();
  const m = await import("../worker/db");
  return { db: m.supabaseWorkerDb(), TTL: m.CONEXAO_TTL_MS };
}
const app = (id: string, last_used_at: string | null) => ({
  id, connection_id: "C1", label: id, app_id: null, app_secret_enc: null, token_enc: `enc-${id}`,
  is_default: id === "A1", active: true, status: "ok", last_error: null, last_used_at, created_at: "2026-01-01T00:00:00Z",
});

describe("cache de conexão do worker", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    banco.tabelas = {
      ad_accounts: [{ id: "ACC1", fb_account_id: "act_1", connection_id: "C1" }, { id: "ACC2", fb_account_id: "act_2", connection_id: "C1" }],
      connections: [{ id: "C1", name: "Perfil", kind: "profile", token_enc: "enc-conn", app_secret_enc: null, app_id: null, proxy_mode: "none" }],
      proxy_settings: [{ id: 1, block_ip_leak: false, require_remote_dns: true }],
      connection_apps: [app("A1", null), app("A2", "2026-11-30T00:00:00Z")],
    };
    banco.leituras = {};
    banco.rpc = [];
    banco.antesDeLerApps = null;
  });
  afterEach(() => vi.useRealTimers());

  it("lê a conexão uma vez só (sem a 2ª leitura do proxy) e reaproveita dentro do TTL", async () => {
    const { db, TTL } = await carregar();
    const a = await db.getAccount("ACC1");
    expect(a).toMatchObject({ fb_account_id: "act_1", connection: { id: "C1", kind: "profile", token_enc: "enc-conn", proxy: null } });
    expect(a.connection?.apps?.map((x) => x.id)).toEqual(["A1", "A2"]);
    expect(banco.leituras).toEqual({ connections: 1, proxy_settings: 1, connection_apps: 1 });

    vi.setSystemTime(T0 + TTL - 1);
    expect((await db.getAccount("ACC2")).connection?.id).toBe("C1");
    expect(banco.leituras).toEqual({ connections: 1, proxy_settings: 1, connection_apps: 1 });

    vi.setSystemTime(T0 + TTL);
    await db.getAccount("ACC1");
    expect(banco.leituras).toEqual({ connections: 2, proxy_settings: 2, connection_apps: 2 });
    expect(banco.rpc.map((r) => r.fn)).toEqual(["worker_conta", "worker_conta", "worker_conta"]);
  });

  // mudanças feitas no web não passam pelo worker: a versão da conexão muda e o cache é descartado
  it("reconexão no web vale no próximo item", async () => {
    const { db } = await carregar();
    await db.getAccount("ACC1");
    banco.tabelas.connection_apps[0].token_enc = "enc-novo";
    expect((await db.getAccount("ACC1")).connection?.apps?.[0].token_enc).toBe("enc-novo");
  });

  it("bloqueio global de vazamento de IP ligado no web vale no próximo item", async () => {
    const { db } = await carregar();
    expect((await db.getAccount("ACC1")).connection?.proxy).toBeNull();
    banco.tabelas.proxy_settings[0].block_ip_leak = true;
    expect((await db.getAccount("ACC1")).connection?.proxy).toMatchObject({ blocked: expect.stringContaining("vazamento de IP") });
  });

  it("app que falhou não é servido do cache: a próxima leitura vem do banco", async () => {
    const { db } = await carregar();
    await db.getAccount("ACC1");
    await db.markConnectionAppError!("A1", "auth", "Token expirado ou inválido.", new Date().toISOString());
    expect(banco.tabelas.connection_apps[0]).toMatchObject({ status: "expired" });
    const a = await db.getAccount("ACC1");
    expect(banco.leituras.connection_apps).toBe(2);
    expect(a.connection?.apps?.find((x) => x.id === "A1")).toMatchObject({ status: "expired" });
  });

  it("leitura que começou antes de um app falhar não entra no cache", async () => {
    const { db } = await carregar();
    banco.antesDeLerApps = async () => {
      banco.antesDeLerApps = null;
      await db.markConnectionAppError!("A1", "rate_limit", "Limite", new Date().toISOString());
    };
    await db.getAccount("ACC1");
    await db.getAccount("ACC1");
    expect(banco.leituras.connections).toBe(2);
  });

  it("conexão marcada como expirada é relida", async () => {
    const { db } = await carregar();
    await db.getAccount("ACC1");
    await db.markConnectionExpired("C1", "Reconecte a conexão Perfil");
    await db.getAccount("ACC1");
    expect(banco.leituras.connections).toBe(2);
  });

  it("uso de um app atualiza o cache para o rodízio seguir pelo app usado há mais tempo", async () => {
    const { db } = await carregar();
    await db.getAccount("ACC1");
    await db.markConnectionAppUsed!("A1", "2026-12-01T12:00:00.000Z");
    const apps = (await db.getAccount("ACC1")).connection?.apps ?? [];
    expect(banco.leituras.connection_apps).toBe(1);
    expect(apps.find((x) => x.id === "A1")?.last_used_at).toBe("2026-12-01T12:00:00.000Z");
  });

  it("failPendingByConnection filtra pela conexão no banco (RPC) em vez de listar as contas", async () => {
    const { db } = await carregar();
    expect(await db.failPendingByConnection("C1", "Reconecte", "conexao")).toEqual(["J1", "J2"]);
    expect(banco.rpc).toEqual([{ fn: "fail_pending_by_connection", args: { p_connection: "C1", p_error: "Reconecte", p_error_kind: "conexao" } }]);
    expect(banco.leituras.ad_accounts).toBeUndefined();
  });
});
