import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProxyDbLike } from "@/lib/proxy/resolve";

const st = vi.hoisted(() => ({ chamadas: [] as { action: string; input: Record<string, unknown> }[] }));
vi.mock("@/app/(app)/conexoes/actions", () => ({
  adicionarUsuarioSistema: async (input: Record<string, unknown>) => { st.chamadas.push({ action: "system_user", input }); return { ok: true }; },
  adicionarApp: async (input: Record<string, unknown>) => { st.chamadas.push({ action: "app", input }); return { ok: true }; },
  iniciarConexaoPerfil: async () => ({ ok: true }),
}));
vi.mock("@/app/(app)/conexoes/proxy-actions", () => ({ testarProxyAvulso: async () => ({ ok: false, error: "x" }) }));

const { defaultProxyDraft, erroProxyDraft, ProxySelector, toProxySelection } = await import("@/app/(app)/conexoes/proxy");
const { enviarConexao, estadoSalvo } = await import("@/app/(app)/conexoes/tutorial-conexao");
const { prepareConnectionProxyPatch } = await import("@/lib/proxy/resolve");

type Draft = ReturnType<typeof defaultProxyDraft>;
const ativo = { id: "p1", name: "Proxy EUA", protocol: "socks5" as const, host: "198.51.100.7", port: 1080, country: "US", active: true, last_ip: null, last_latency_ms: null };
const estrito = { block_ip_leak: true, require_remote_dns: true };
const livre = { block_ip_leak: false, require_remote_dns: true };
const custom = (patch: Partial<Draft> = {}): Draft => ({
  ...defaultProxyDraft(estrito, []),
  host: "198.51.100.9", port: "1080", username: "alice", password: "segredo_super_forte", ...patch,
});

// banco falso mínimo para prepareConnectionProxyPatch: proxy_settings e proxies
function fakeDb(settings: { block_ip_leak: boolean; require_remote_dns: boolean }, proxies: Record<string, unknown>[]): ProxyDbLike {
  return {
    from(table: string) {
      let filtro: [string, unknown] | null = null;
      const linhas = () => (table === "proxy_settings" ? [settings] : proxies.filter((p) => !filtro || p[filtro[0]] === filtro[1]));
      const chain = {
        eq(col: string, val: unknown) { filtro = [col, val]; return chain; },
        maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
        order: async () => ({ data: linhas(), error: null }),
      };
      return { select: () => chain };
    },
  };
}

describe("validação do proxy antes de seguir (modal e tutorial)", () => {
  it("modo estrito recusa Sem proxy", () => {
    expect(erroProxyDraft({ ...custom(), mode: "none" }, estrito, [ativo])).toMatch(/anti-vazamento/);
    expect(erroProxyDraft({ ...custom(), mode: "none" }, livre, [])).toBeNull();
  });
  it("pool automático exige ao menos um proxy ativo", () => {
    const pool = { ...custom(), mode: "pool" as const, proxyId: "" };
    expect(erroProxyDraft(pool, estrito, [{ ...ativo, active: false }])).toMatch(/Cadastre e ative/);
    expect(erroProxyDraft(pool, estrito, [ativo])).toBeNull();
  });
  it("pool com proxy escolhido exige que ele ainda esteja ativo", () => {
    const pool = { ...custom(), mode: "pool" as const, proxyId: "p1" };
    expect(erroProxyDraft(pool, estrito, [ativo])).toBeNull();
    expect(erroProxyDraft(pool, estrito, [{ ...ativo, active: false }])).toMatch(/não está mais ativo/);
    expect(erroProxyDraft(pool, estrito, [{ ...ativo, id: "p2" }])).toMatch(/não está mais ativo/);
  });
  it("personalizado exige host e porta", () => {
    expect(erroProxyDraft(custom({ host: " " }), estrito, [])).toMatch(/host e porta/);
    expect(erroProxyDraft(custom({ port: "" }), estrito, [])).toMatch(/host e porta/);
    expect(erroProxyDraft(custom(), estrito, [])).toBeNull();
  });
});

describe("tutorial de conexão: proxy", () => {
  beforeEach(() => { st.chamadas = []; });

  it("envia o proxy escolhido para adicionarUsuarioSistema e adicionarApp", async () => {
    const proxy = toProxySelection(custom());
    const cred = { token: "EAAtoken123456", appSecret: "segredo_do_app", apelido: "" };
    const base = { ramo: null, passo: 9, marcadas: [], bm: "Minha BM", perfil: "Meu perfil", appId: "123456" };
    await enviarConexao({ ...base, ramo: "system_user" }, cred, proxy);
    await enviarConexao({ ...base, ramo: "app" }, cred, proxy);
    expect(st.chamadas).toEqual([
      { action: "system_user", input: { token: cred.token, nome: "Minha BM", proxy } },
      { action: "app", input: { appId: "123456", appSecret: cred.appSecret, token: cred.token, nome: "Meu perfil", proxy } },
    ]);
    expect(proxy).toMatchObject({ mode: "custom", custom: { host: "198.51.100.9", port: 1080, username: "alice", password: "segredo_super_forte" } });
  });

  it("o estado salvo no navegador não leva usuário nem senha do proxy", () => {
    const s = { ramo: "app" as const, passo: 4, marcadas: ["a:0"], bm: "", perfil: "P", appId: "123456" };
    const json = JSON.stringify(estadoSalvo({ ...s, proxy: custom(), token: "EAAtoken" } as typeof s));
    expect(JSON.parse(json)).toEqual(s);
    expect(json).not.toMatch(/alice|segredo_super_forte|username|password|EAAtoken/);
  });

  it("com bloqueio global, o proxy padrão do tutorial (cadastrado ou personalizado) passa no servidor", async () => {
    const db = fakeDb(estrito, [{ ...ativo, username_enc: null, password_enc: null }]);
    const doPool = defaultProxyDraft(estrito, [ativo]);
    expect(doPool.mode).toBe("pool");
    expect(erroProxyDraft(doPool, estrito, [ativo])).toBeNull();
    expect(await prepareConnectionProxyPatch(db, toProxySelection(doPool))).toMatchObject({ ok: true, patch: { proxy_mode: "pool" } });

    const personalizado = custom();
    expect(personalizado.mode).toBe("custom");
    expect(await prepareConnectionProxyPatch(fakeDb(estrito, []), toProxySelection(personalizado))).toMatchObject({ ok: true, patch: { proxy_mode: "custom" } });

    // sem a seleção do tutorial a action cairia em "none", recusado no modo estrito
    expect(await prepareConnectionProxyPatch(db, { mode: "none", blockIpLeak: true })).toMatchObject({ ok: false, error: expect.stringMatching(/anti-vazamento/) });
  });

  it("o seletor de proxy avisa que proxy não impede vínculo de contas na Meta", () => {
    const html = renderToStaticMarkup(createElement(ProxySelector, { label: "Escolha o proxy", value: custom(), onChange: () => {}, proxies: [ativo], settings: estrito }));
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/não impede a Meta de ligar perfis e contas pela BM, forma de pagamento, pixel ou criativos/);
  });
});
