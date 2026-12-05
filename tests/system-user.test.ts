import { describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";
import { PERMISSOES_OBRIGATORIAS } from "@/lib/meta/erros";
import type { Store } from "@/lib/meta/store";
import { criarSystemUser, listarBMs, resumoAtivos } from "@/lib/meta/system-user";

const cred = { appId: "555", appSecret: "segredo-do-app", token: "tok-admin" };
const conn = { id: "novo", kind: "system_user", name: "AdsForge" };
const fakeDb = () =>
  ({
    findConnection: vi.fn().mockResolvedValue(null),
    insertConnection: vi.fn().mockResolvedValue(conn),
    patchConnection: vi.fn().mockResolvedValue(undefined),
    setFbName: vi.fn().mockResolvedValue(undefined),
  }) as unknown as Store;

type Call = { token: string; path: string; method?: string; params?: Record<string, unknown>; appSecret?: unknown };

// graph falso: responde por caminho; `falhar` lista caminhos que devolvem erro da Meta
function fakeMeta(o: { existentes?: { id: string; name: string; role: string }[]; falhar?: string[]; contas?: string[] | null; paginas?: string[] } = {}) {
  const calls: Call[] = [];
  const erro = () => new MetaError("x", 100, "invalid", "x", undefined, undefined, "Invalid parameter");
  const graph = vi.fn(async (token: string, path: string, opts: { method?: string; params?: Record<string, unknown>; appSecret?: unknown } = {}) => {
    calls.push({ token, path, method: opts.method, params: opts.params, appSecret: opts.appSecret });
    if (o.falhar?.includes(path)) throw erro();
    if (path === "bm1/system_users") return { id: "su9" };
    if (path.endsWith("/applications")) return { success: true };
    if (path.endsWith("/access_tokens")) return { access_token: "tok-su" };
    if (path === "debug_token") return { data: { app_id: "555", user_id: "su9", is_valid: true, scopes: [...PERMISSOES_OBRIGATORIAS] } };
    if (path === "bm1") return { name: "Minha BM" };
    if (path.endsWith("/assigned_users")) return { success: true };
    throw new Error(`caminho inesperado ${path}`);
  });
  const graphPaged = vi.fn(async (token: string, path: string, params: Record<string, unknown>, opts: { appSecret?: unknown } = {}) => {
    calls.push({ token, path, params, appSecret: opts.appSecret });
    if (path === "me/businesses") return [{ id: "bm1", name: "Minha BM" }, { id: "bm2" }];
    if (path === "bm1/system_users") return o.existentes ?? [];
    if (path === "bm1/owned_ad_accounts") { if (o.contas === null) throw erro(); return (o.contas ?? ["act_1", "act_2"]).map((id) => ({ id })); }
    if (path === "bm1/owned_pages") return (o.paginas ?? ["p1"]).map((id) => ({ id }));
    throw new Error(`caminho inesperado ${path}`);
  });
  return { calls, deps: { graph: graph as never, graphPaged: graphPaged as never } };
}

describe("criação assistida de usuário do sistema", () => {
  it("listarBMs lê me/businesses com o segredo do app e usa o id quando falta nome", async () => {
    const m = fakeMeta();
    expect(await listarBMs(cred, m.deps)).toEqual([{ id: "bm1", name: "Minha BM" }, { id: "bm2", name: "bm2" }]);
    expect(m.calls[0]).toMatchObject({ token: "tok-admin", path: "me/businesses", appSecret: "segredo-do-app" });
  });

  it("cria o usuário do sistema Administrador, gera o token para o app da conexão, salva e atribui os ativos", async () => {
    const m = fakeMeta();
    const db = fakeDb();
    const r = await criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...m.deps, db, createdBy: "dono1" });
    const post = (p: string) => m.calls.find((c) => c.path === p && c.method === "POST");
    expect(post("bm1/system_users")?.params).toEqual({ name: "AdsForge", role: "ADMIN" });
    expect(post("su9/applications")?.params).toEqual({ business_app: "555" });
    expect(post("su9/access_tokens")?.params).toEqual({ business_app: "555", scope: PERMISSOES_OBRIGATORIAS.join(",") });
    // toda chamada com o token do admin leva o proof do segredo do app da conexão (nunca o do env)
    expect(m.calls.filter((c) => c.token === "tok-admin").every((c) => c.appSecret === "segredo-do-app")).toBe(true);
    const row = (db.insertConnection as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(row).toMatchObject({ kind: "system_user", fb_user_id: "su9", fb_business_id: "bm1", app_id: "555", name: "AdsForge", created_by: "dono1" });
    expect(row.token_enc).not.toContain("tok-su");
    expect(post("act_1/assigned_users")?.params).toEqual({ user: "su9", tasks: ["MANAGE", "ADVERTISE", "ANALYZE"], business: "bm1" });
    expect(post("p1/assigned_users")?.params).toEqual({ user: "su9", tasks: ["ADVERTISE", "ANALYZE"] });
    expect(r).toMatchObject({ connection: { id: "novo" }, contas: { ok: 2, falha: 0, pendente: 0 }, paginas: { ok: 1, falha: 0, pendente: 0 } });
  });

  it("tentar de novo reaproveita o usuário do sistema Administrador com o mesmo nome (a API não apaga)", async () => {
    const m = fakeMeta({ existentes: [{ id: "suX", name: "AdsForge", role: "EMPLOYEE" }, { id: "su7", name: "AdsForge", role: "ADMIN" }] });
    await criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...m.deps, db: fakeDb() });
    expect(m.calls.some((c) => c.path === "bm1/system_users" && c.method === "POST")).toBe(false);
    expect(m.calls.some((c) => c.path === "su7/access_tokens")).toBe(true);
  });

  it("falha ao gerar o token: erro em português dizendo a etapa, nada salvo nem atribuído", async () => {
    const m = fakeMeta({ falhar: ["su9/access_tokens"] });
    const db = fakeDb();
    const p = criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...m.deps, db });
    await expect(p).rejects.toThrow(/^Não deu para gerar o token do usuário do sistema: O Facebook recusou os dados enviados/);
    expect(db.insertConnection).not.toHaveBeenCalled();
    expect(m.calls.some((c) => c.path.endsWith("/assigned_users"))).toBe(false);
  });

  it("instalar o app que já está instalado não interrompe", async () => {
    const m = fakeMeta({ falhar: ["su9/applications"] });
    await expect(criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...m.deps, db: fakeDb() })).resolves.toBeTruthy();
  });

  it("atribuição que falha é contada e a lista que não abre vira pendente", async () => {
    const m = fakeMeta({ falhar: ["act_2/assigned_users"] });
    const r = await criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...m.deps, db: fakeDb() });
    expect(r.contas).toEqual({ ok: 1, falha: 1, pendente: 0 });
    const sem = await criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...fakeMeta({ contas: null }).deps, db: fakeDb() });
    expect(sem.contas).toEqual({ ok: 0, falha: 0, pendente: -1 });
  });

  it("atribui no máximo 50 contas e deixa o resto como pendente", async () => {
    const m = fakeMeta({ contas: Array.from({ length: 53 }, (_, i) => `act_${i}`) });
    const r = await criarSystemUser(cred, { bmId: "bm1", nome: "AdsForge" }, { ...m.deps, db: fakeDb() });
    expect(r.contas).toEqual({ ok: 50, falha: 0, pendente: 3 });
  });

  it("resumoAtivos só manda ao Business Manager quando faltou atribuir", () => {
    const ok = { ok: 2, falha: 0, pendente: 0 };
    expect(resumoAtivos(ok, { ok: 1, falha: 0, pendente: 0 })).toBe(
      "Usuário do sistema criado e conectado. Atribuídas a ele: 2 contas de anúncio e 1 página da BM. Pixels e catálogos, se for usar, atribua no Business Manager.",
    );
    expect(resumoAtivos(ok, { ok: 0, falha: 0, pendente: -1 })).toMatch(/não foram atribuídas: termine em Business Manager/);
    expect(resumoAtivos({ ok: 1, falha: 1, pendente: 0 }, ok)).toMatch(/1 conta de anúncio .*não foram atribuídas/);
  });
});
