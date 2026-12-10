import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateKey, hashKey, readBearer, keyNameSchema } from "@/lib/mcp/api-key";
import { claudeCodeCommand, mcpConfig } from "@/lib/mcp/config";
import { listCampaigns, listAccounts, listJobs, dashboardSummary, getJobDetail, type McpMember } from "@/lib/mcp/data";
import { authenticateKey, runTool } from "@/lib/mcp/server";
import { updateBudget, changeStatus } from "@/lib/mcp/write";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";

// fake Meta and proxy: writes go out through the connection proxy, never directly
const meta = vi.hoisted(() => ({ graph: vi.fn(), proxy: { target: { protocol: "socks5", host: "proxy.exemplo", port: 1080 }, requireRemoteDns: true } }));
vi.mock("@/lib/meta/client", async (original) => ({ ...(await original<typeof import("@/lib/meta/client")>()), graph: meta.graph }));
vi.mock("@/lib/proxy/resolve", () => ({ loadConnectionProxyById: vi.fn(async () => meta.proxy) }));

// ---------- fake Supabase: filters rows in memory; an "a.b" path goes into the embedded resource (like PostgREST !inner) ----------
type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, missingTables: new Set<string>() }));

function valuesAt(r: unknown, path: string[]): unknown[] {
  if (!path.length) return [r];
  if (Array.isArray(r)) return r.flatMap((x) => valuesAt(x, path));
  return r && typeof r === "object" ? valuesAt((r as Row)[path[0]], path.slice(1)) : [undefined];
}
function fakeClient(): SupabaseClient {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let head = false, singleRow = false, lim = Infinity, sortBy: [string, boolean] | null = null, change: Row | null = null, inserted: Row | null = null;
    const f = (col: string, p: (v: unknown) => boolean) => { filters.push((r) => valuesAt(r, col.split(".")).some(p)); return b; };
    const b = {
      select: (_c?: string, o?: { head?: boolean }) => { head = !!o?.head; return b; },
      eq: (c: string, v: unknown) => f(c, (x) => x === v),
      in: (c: string, v: unknown[]) => f(c, (x) => v.includes(x)),
      is: (c: string, v: null) => f(c, (x) => (x ?? null) === v),
      gt: (c: string, v: number) => f(c, (x) => (x as number) > v),
      gte: (c: string, v: string) => f(c, (x) => typeof x === "string" && x >= v),
      not: (c: string, _op: "is", v: null) => f(c, (x) => (x ?? null) !== v),
      order: (c: string, o?: { ascending?: boolean }) => { sortBy = [c, o?.ascending !== false]; return b; },
      limit: (n: number, o?: { referencedTable?: string }) => { if (!o) lim = n; return b; },
      maybeSingle: () => { singleRow = true; return b; },
      single: () => { singleRow = true; return b; },
      insert: (r: Row) => { inserted = r; return b; },
      update: (r: Row) => { change = r; return b; },
      then: (ok: (r: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve().then(() => {
        if (store.missingTables.has(table)) return { data: null, count: null, error: { code: "PGRST205", message: `Could not find the table 'public.${table}'` } };
        const t = (store.tables[table] ??= []);
        if (inserted) { t.push(inserted); return { data: null, error: null }; }
        let rows = t.filter((r) => filters.every((p) => p(r)));
        if (change) { rows.forEach((r) => Object.assign(r, change)); return { data: null, error: null }; }
        if (sortBy) { const [c, asc] = sortBy; rows = [...rows].sort((x, y) => String(x[c] ?? "").localeCompare(String(y[c] ?? "")) * (asc ? 1 : -1)); }
        rows = rows.slice(0, lim);
        return head ? { data: null, count: rows.length, error: null } : { data: singleRow ? (rows[0] ?? null) : rows, error: null };
      }).then(ok, reject),
    };
    return b;
  };
  return { from } as unknown as SupabaseClient;
}

// ---------- data: A1 granted to the manager; A2 not ----------
const OWNER = "d0000000-0000-4000-8000-000000000001", MANAGER = "d0000000-0000-4000-8000-000000000002", VIEWER = "d0000000-0000-4000-8000-000000000003";
const A1 = "a0000000-0000-4000-8000-000000000001", A2 = "a0000000-0000-4000-8000-000000000002";
const J1 = "b0000000-0000-4000-8000-000000000001", J2 = "b0000000-0000-4000-8000-000000000002", J3 = "b0000000-0000-4000-8000-000000000003", J4 = "b0000000-0000-4000-8000-000000000004";
const K1 = "c0000000-0000-4000-8000-000000000001", K2 = "c0000000-0000-4000-8000-000000000002";
const NOW = new Date("2026-12-05T15:00:00Z");
const K3 = "c0000000-0000-4000-8000-000000000003";
const KEY = `afk_${"x".repeat(43)}`, REVOKED = `afk_${"y".repeat(43)}`, WRITE_KEY = `afk_${"w".repeat(43)}`;
const member = (userId: string, role: McpMember["role"], accounts: string[] = []): McpMember => ({ userId, role, allowedAccountIds: new Set(accounts) });

function seed() {
  const jobs: Row[] = [
    { id: J1, name: "Lote A1", status: "partial", total: 3, done: 2, failed: 1, created_by: OWNER, created_at: "2026-12-05T13:00:00Z", deleted_at: null, config: { segredo: "não sai" } },
    { id: J2, name: "Lote A2", status: "running", total: 1, done: 0, failed: 0, created_by: OWNER, created_at: "2026-12-05T12:00:00Z", deleted_at: null },
    { id: J3, name: "Rascunho do gestor", status: "draft", total: 0, done: 0, failed: 0, created_by: MANAGER, created_at: "2026-12-04T12:00:00Z", deleted_at: null },
    { id: J4, name: "Na lixeira", status: "done", total: 1, done: 1, failed: 0, created_by: OWNER, created_at: "2026-12-01T12:00:00Z", deleted_at: "2026-12-02T12:00:00Z" },
  ];
  const items: Row[] = [
    { id: "i1", job_id: J1, ad_account_id: A1, level: "campaign", parent_id: null, seq: 0, name: "Camp A1", status: "done", fb_id: "111", error: null, started_at: "2026-12-05T13:01:00Z", payload: { token: "nunca" } },
    { id: "i2", job_id: J1, ad_account_id: A1, level: "ad", parent_id: "i1", seq: 1, name: "Ad ok", status: "done", fb_id: "112", error: null, started_at: "2026-12-05T13:02:00Z" },
    { id: "i3", job_id: J1, ad_account_id: A1, level: "ad", parent_id: "i1", seq: 2, name: "Ad ruim", status: "failed", fb_id: null, error: "Criativo recusado", started_at: "2026-12-05T13:03:00Z" },
    { id: "i4", job_id: J2, ad_account_id: A2, level: "campaign", parent_id: null, seq: 0, name: "Camp A2", status: "done", fb_id: "221", error: null, started_at: "2026-12-05T12:01:00Z" },
    { id: "i5", job_id: J4, ad_account_id: A1, level: "campaign", parent_id: null, seq: 0, name: "Camp apagada", status: "done", fb_id: "331", error: null, started_at: "2026-12-01T12:01:00Z" },
  ];
  // embedded resources PostgREST would build
  for (const j of jobs) j.bulk_items = items.filter((i) => i.job_id === j.id).map((i) => ({ ad_account_id: i.ad_account_id }));
  for (const i of items) i.bulk_jobs = { deleted_at: jobs.find((j) => j.id === i.job_id)!.deleted_at };
  store.missingTables = new Set();
  store.tables = {
    ad_accounts: [
      { id: A1, connection_id: "x1", name: "Conta Um", nickname: "Loja", fb_account_id: "act_1", currency: "BRL", timezone: "America/Sao_Paulo", status: "ativa", payment_state: "Cartão", archived: false, last_sync_at: null },
      { id: A2, connection_id: "x1", name: "Conta Dois", nickname: null, fb_account_id: "act_2", currency: "USD", timezone: null, status: "desativada", payment_state: null, archived: false, last_sync_at: null },
    ],
    connections: [{ id: "x1", kind: "profile", name: "Perfil", status: "ok", token_enc: "SEGREDO" }],
    connection_apps: [
      { id: "app-a", connection_id: "x1", label: "APP 1", app_id: null, app_secret_enc: null, token_enc: encrypt("tok-a"), is_default: true, active: true, status: "ok", last_error: null, last_used_at: null, created_at: "2026-12-01T00:00:00Z" },
      { id: "app-b", connection_id: "x1", label: "APP 2", app_id: null, app_secret_enc: null, token_enc: encrypt("tok-b"), is_default: false, active: true, status: "ok", last_error: null, last_used_at: "2026-12-02T00:00:00Z", created_at: "2026-12-01T00:00:00Z" },
    ],
    activity_log: [],
    bulk_jobs: jobs, bulk_items: items,
    members: [{ user_id: OWNER, role: "dono", name: "Dona" }, { user_id: MANAGER, role: "gestor", name: "Gil" }, { user_id: VIEWER, role: "visualizador", name: "Vera" }],
    member_accounts: [{ user_id: MANAGER, ad_account_id: A1 }, { user_id: VIEWER, ad_account_id: A1 }],
    api_keys: [
      { id: K1, user_id: MANAGER, key_hash: hashKey(KEY), revoked_at: null, last_used_at: null },
      { id: K2, user_id: MANAGER, key_hash: hashKey(REVOKED), revoked_at: "2026-12-01T00:00:00Z", last_used_at: null },
      { id: K3, user_id: OWNER, key_hash: hashKey(WRITE_KEY), revoked_at: null, last_used_at: null, scopes: ["leitura", "escrita"] },
    ],
    api_key_activity: [],
  };
}
beforeEach(() => {
  seed();
  meta.graph.mockReset();
  // GET returns the node like Meta: account, level field and budget; POST confirms
  meta.graph.mockImplementation(async (_token: string, id: string, o?: { method?: string }) => {
    if (o?.method === "POST") return { success: true };
    if (id === "111") return { account_id: "1", objective: "OUTCOME_SALES", status: "PAUSED", daily_budget: "5000" };
    if (id === "112") return { account_id: "1", adset_id: "999", status: "ACTIVE" };
    if (id === "221") return { account_id: "2", objective: "OUTCOME_SALES", status: "ACTIVE", daily_budget: "1000" };
    throw new Error(`nó inesperado ${id}`);
  });
});

describe("access key", () => {
  it("generates afk_ + 43 characters, stores the sha256 hex and the prefix; each key is different", () => {
    const a = generateKey(), b = generateKey();
    expect(a.key).toMatch(/^afk_[A-Za-z0-9_-]{43}$/);
    expect(a.hash).toBe(createHash("sha256").update(a.key).digest("hex"));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.prefix).toBe(a.key.slice(0, 8));
    expect(a.key).not.toBe(b.key);
  });
  it("reads only 'Bearer <key in the format>'", () => {
    expect(readBearer(`Bearer ${KEY}`)).toBe(KEY);
    expect(readBearer(`bearer  ${KEY} `)).toBe(KEY);
    for (const h of [null, "", KEY, `Basic ${KEY}`, "Bearer afk_curta", `Bearer ${KEY}x`, `Bearer ${KEY} extra`]) expect(readBearer(h)).toBeNull();
  });
  it("name of 1 to 60 characters, without surrounding spaces", () => {
    expect(keyNameSchema.parse("  Claude  ")).toBe("Claude");
    expect(keyNameSchema.safeParse("   ").success).toBe(false);
    expect(keyNameSchema.safeParse("x".repeat(61)).success).toBe(false);
  });
  it("assistant configuration with the real URL and the key (or the placeholder)", () => {
    const url = "https://adsforge.exemplo/api/mcp";
    expect(JSON.parse(mcpConfig(url, KEY))).toEqual({ mcpServers: { adsforge: { type: "http", url, headers: { Authorization: `Bearer ${KEY}` } } } });
    expect(mcpConfig(url)).toContain("Bearer SUA_CHAVE");
    expect(claudeCodeCommand(url, KEY)).toBe(`claude mcp add --transport http adsforge ${url} --header "Authorization: Bearer ${KEY}"`);
  });
});

describe("authenticateKey", () => {
  it("a valid key becomes the session of the key owner, with role and accounts", async () => {
    const s = await authenticateKey(fakeClient(), `Bearer ${KEY}`);
    expect(s).toEqual({ keyId: K1, me: { userId: MANAGER, role: "gestor", allowedAccountIds: new Set([A1]) }, scopes: ["leitura"] });
    expect(await authenticateKey(fakeClient(), `Bearer ${WRITE_KEY}`)).toMatchObject({ keyId: K3, scopes: ["leitura", "escrita"] });
  });
  it("no key, wrong key, revoked or from a former member: null", async () => {
    expect(await authenticateKey(fakeClient(), null)).toBeNull();
    expect(await authenticateKey(fakeClient(), `Bearer afk_${"z".repeat(43)}`)).toBeNull();
    expect(await authenticateKey(fakeClient(), `Bearer ${REVOKED}`)).toBeNull();
    store.tables.members = store.tables.members.filter((m) => m.user_id !== MANAGER);
    expect(await authenticateKey(fakeClient(), `Bearer ${KEY}`)).toBeNull();
  });
  it("without migration 0022: warns instead of crashing", async () => {
    store.missingTables.add("api_keys");
    expect(await authenticateKey(fakeClient(), `Bearer ${KEY}`)).toBe("sem-migracao");
  });
});

describe("tools: scoping by role and format", () => {
  it("listar_contas: owner sees all; manager and viewer only granted ones; pode_agir follows canAct", async () => {
    expect((await listAccounts(fakeClient(), member(OWNER, "dono"))).contas.map((c) => [c.nome, c.pode_agir])).toEqual([["Conta Dois", true], ["Loja", true]]); // ordered by Facebook name
    expect(await listAccounts(fakeClient(), member(MANAGER, "gestor", [A1]))).toEqual({
      contas: [{ id: A1, nome: "Loja", nome_facebook: "Conta Um", id_facebook: "act_1", moeda: "BRL", fuso: "America/Sao_Paulo", status: "ativa", pagamento: "Cartão", arquivada: false, ultima_sincronizacao: null, pode_agir: true }],
    });
    expect((await listAccounts(fakeClient(), member(VIEWER, "visualizador", [A1]))).contas.map((c) => c.pode_agir)).toEqual([false]);
    expect((await listAccounts(fakeClient(), member(MANAGER, "gestor"))).contas).toEqual([]);
  });

  it("listar_lotes: manager sees their own and those of granted accounts; trash only when asked", async () => {
    const owner = await listJobs(fakeClient(), member(OWNER, "dono"));
    expect(owner.lotes.map((l) => l.id)).toEqual([J1, J2, J3]);
    expect(owner.lotes[0]).toEqual({ id: J1, nome: "Lote A1", status: "partial", total: 3, concluidos: 2, falhas: 1, criado_em: "2026-12-05T13:00:00Z", na_lixeira: false });
    expect((await listJobs(fakeClient(), member(MANAGER, "gestor", [A1]))).lotes.map((l) => l.id)).toEqual([J1, J3]);
    expect((await listJobs(fakeClient(), member(MANAGER, "gestor", [A1]), { incluirLixeira: true })).lotes.map((l) => l.id)).toEqual([J1, J3, J4]);
    expect((await listJobs(fakeClient(), member(OWNER, "dono"), { status: ["running"] })).lotes.map((l) => l.id)).toEqual([J2]);
  });

  it("ver_lote: items without payload; a job of a non-granted account does not exist for the manager", async () => {
    const r = await getJobDetail(fakeClient(), member(MANAGER, "gestor", [A1]), J1);
    expect(r.lote.id).toBe(J1);
    expect(r.itens).toEqual([
      { id: "i1", nivel: "campaign", pai: null, nome: "Camp A1", status: "done", id_facebook: "111", erro: null, conta: A1 },
      { id: "i2", nivel: "ad", pai: "i1", nome: "Ad ok", status: "done", id_facebook: "112", erro: null, conta: A1 },
      { id: "i3", nivel: "ad", pai: "i1", nome: "Ad ruim", status: "failed", id_facebook: null, erro: "Criativo recusado", conta: A1 },
    ]);
    expect(JSON.stringify(r)).not.toMatch(/nunca|segredo/);
    await expect(getJobDetail(fakeClient(), member(MANAGER, "gestor", [A1]), J2)).rejects.toThrow("Lote não encontrado.");
    expect((await getJobDetail(fakeClient(), member(MANAGER, "gestor", [A1]), J3)).itens).toEqual([]); // their own draft, without items
    expect((await getJobDetail(fakeClient(), member(OWNER, "dono"), J2)).itens).toHaveLength(1);
  });

  it("listar_campanhas: the ones published in visible accounts; a non-granted account is rejected", async () => {
    expect(await listCampaigns(fakeClient(), member(MANAGER, "gestor", [A1]))).toEqual({
      campanhas: [
        { id_facebook: "111", nome: "Camp A1", conta: A1, nome_conta: "Loja", lote: J1, criada_em: "2026-12-05T13:01:00Z" },
        { id_facebook: "331", nome: "Camp apagada", conta: A1, nome_conta: "Loja", lote: J4, criada_em: "2026-12-01T12:01:00Z" },
      ],
    });
    expect((await listCampaigns(fakeClient(), member(OWNER, "dono"), { conta: A2 })).campanhas.map((c) => c.id_facebook)).toEqual(["221"]);
    await expect(listCampaigns(fakeClient(), member(MANAGER, "gestor", [A1]), { conta: A2 })).rejects.toThrow("Conta não encontrada.");
  });

  it("resumo_dashboard: Dashboard numbers scoped by accounts", async () => {
    expect(await dashboardSummary(fakeClient(), member(OWNER, "dono"), NOW)).toEqual({
      contas: { ativas: 1, total: 2, com_problema: 1 },
      produtividade: { campanhas_hoje: 2, anuncios_hoje: 1, campanhas_7_dias: 2 },
      aprovacao: { taxa_percentual: 50, anuncios_criados: 1, anuncios_com_falha: 1 },
      lotes_na_fila: 1,
      alertas: [{ tipo: "erro", texto: "1 conta com problema" }, { tipo: "aviso", texto: "1 lote com falha" }],
    });
    const g = await dashboardSummary(fakeClient(), member(MANAGER, "gestor", [A1]), NOW);
    expect(g.contas).toEqual({ ativas: 1, total: 1, com_problema: 0 });
    expect(g.produtividade.campanhas_hoje).toBe(1);
    expect(g.lotes_na_fila).toBe(0);
  });

  it("runTool records the activity (ok and error) and does not leak the internal error", async () => {
    const db = fakeClient();
    const ok = await runTool(db, K1, "listar_contas", () => listAccounts(db, member(MANAGER, "gestor", [A1])));
    expect(ok.isError).toBeUndefined();
    expect(JSON.parse(ok.content[0].text).contas).toHaveLength(1);
    const bad = await runTool(db, K1, "ver_lote", () => getJobDetail(db, member(MANAGER, "gestor", [A1]), J2));
    expect(bad).toEqual({ isError: true, content: [{ type: "text", text: "Lote não encontrado." }] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const internal = await runTool(db, K1, "resumo_dashboard", async () => { throw new Error("relation x senha=123"); });
    expect(internal.content[0].text).toBe("Não foi possível ler os dados agora.");
    expect(store.tables.api_key_activity).toEqual([
      { key_id: K1, tool: "listar_contas", result: "ok" }, { key_id: K1, tool: "ver_lote", result: "erro" }, { key_id: K1, tool: "resumo_dashboard", result: "erro" },
    ]);
  });
});

// ---------- /api/mcp route end to end, with the MCP SDK ----------
vi.mock("@/lib/supabase/admin", () => ({ admin: () => fakeClient() }));

const rpc = (payload: unknown, auth?: string) => new Request("http://localhost/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...(auth ? { authorization: auth } : {}) },
  body: JSON.stringify(payload),
});

// 2025 clients receive the response as SSE (event: message / data: {...})
const readBody = async (r: Response) => { const t = await r.text(); return JSON.parse(t.startsWith("{") ? t : /^data: (.*)$/m.exec(t)![1]); };

describe("/api/mcp route", () => {
  it("401 without a key, with a wrong or revoked key (with WWW-Authenticate)", async () => {
    const { POST } = await import("@/app/api/mcp/route");
    for (const auth of [undefined, "Bearer afk_errada", `Bearer afk_${"z".repeat(43)}`, `Bearer ${REVOKED}`]) {
      const r = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, auth));
      expect(r.status).toBe(401);
      expect(r.headers.get("www-authenticate")).toMatch(/^Bearer/);
    }
    expect(store.tables.api_key_activity).toEqual([]);
  });

  it("503 with the migration 0022 notice when the table does not exist", async () => {
    store.missingTables.add("api_keys");
    const { POST } = await import("@/app/api/mcp/route");
    const r = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, `Bearer ${KEY}`));
    expect(r.status).toBe(503);
    expect((await r.json()).error).toContain("0022");
  });

  it("valid key: lists the 5 read tools, calls one, records activity and last use", async () => {
    const { POST } = await import("@/app/api/mcp/route");
    const list = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, `Bearer ${KEY}`));
    expect(list.status).toBe(200);
    const tools = (await readBody(list)).result.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["listar_campanhas", "listar_contas", "listar_lotes", "resumo_dashboard", "ver_lote"]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);

    const r = await POST(rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "listar_lotes", arguments: {} } }, `Bearer ${KEY}`));
    const res = (await readBody(r)).result;
    expect(JSON.parse(res.content[0].text).lotes.map((l: { id: string }) => l.id)).toEqual([J1, J3]); // the key belongs to the manager (A1)
    expect(store.tables.api_key_activity).toEqual([{ key_id: K1, tool: "listar_lotes", result: "ok" }]);
    expect(store.tables.api_keys.find((k) => k.id === K1)!.last_used_at).toEqual(expect.any(String));
  });
});

// ---------- write: only keys with the "writeTools" scope; role, canAct and the account according to Meta before changing anything ----------
const posts = () => meta.graph.mock.calls.filter((c) => c[2]?.method === "POST");

describe("write tools", () => {
  const ctx = (me: McpMember) => ({ db: fakeClient(), me, keyId: K3 });

  it("pause: checks the node on Meta through the connection proxy, sends PAUSED and records it in the history with origem mcp", async () => {
    expect(await changeStatus(ctx(member(MANAGER, "gestor", [A1])), "112", "PAUSED")).toEqual({ id_facebook: "112", status: "PAUSED" });
    expect(meta.graph.mock.calls).toEqual([
      ["tok-a", "112", { params: { fields: "account_id,adset_id,status" }, appSecret: undefined, proxy: meta.proxy }],
      ["tok-a", "112", { method: "POST", params: { status: "PAUSED" }, appSecret: undefined, proxy: meta.proxy }],
    ]);
    expect(store.tables.activity_log).toEqual([{
      user_id: MANAGER, actor_name: "Gil", action: "campanha.status", target_type: "ad", target_id: "112", result: "ok",
      detail: { accountId: A1, status: "PAUSED", origem: "mcp", chave: K3 },
    }]);
  });

  it("viewer key owner, account without canAct or an object AdsForge did not publish: rejects without calling Meta", async () => {
    await expect(changeStatus(ctx(member(VIEWER, "visualizador", [A1])), "111", "PAUSED")).rejects.toThrow("Você não tem permissão para esta ação.");
    await expect(changeStatus(ctx(member(MANAGER, "gestor", [A1])), "221", "PAUSED")).rejects.toThrow(/Objeto não encontrado/); // A2 not granted
    await expect(changeStatus(ctx(member(OWNER, "dono")), "77777", "PAUSED")).rejects.toThrow(/Objeto não encontrado/);
    expect(meta.graph).not.toHaveBeenCalled();
    expect(store.tables.activity_log.map((l) => [l.user_id, l.result])).toEqual([[VIEWER, "erro"], [MANAGER, "erro"], [OWNER, "erro"]]);
  });

  it("an object of a test/warmup job is not activated, but can be paused", async () => {
    store.tables.bulk_items.find((i) => i.id === "i1")!.bulk_jobs = { deleted_at: null, is_warmup_test: true };
    await expect(changeStatus(ctx(member(OWNER, "dono")), "111", "ACTIVE")).rejects.toThrow(/teste\/aquecimento/);
    expect(meta.graph).not.toHaveBeenCalled();
    await changeStatus(ctx(member(OWNER, "dono")), "111", "PAUSED");
    expect(posts()).toEqual([["tok-a", "111", { method: "POST", params: { status: "PAUSED" }, appSecret: undefined, proxy: meta.proxy }]]);
  });

  it("an object Meta reports as another account's or another level is not changed", async () => {
    meta.graph.mockImplementation(async (_t: string, _id: string, o?: { method?: string }) => (o?.method === "POST" ? {} : { account_id: "2", objective: "OUTCOME_SALES" }));
    await expect(changeStatus(ctx(member(OWNER, "dono")), "111", "ACTIVE")).rejects.toThrow("Este objeto não pertence à conta registrada no AdsForge.");
    meta.graph.mockImplementation(async (_t: string, _id: string, o?: { method?: string }) => (o?.method === "POST" ? {} : { account_id: "1", status: "PAUSED" }));
    await expect(changeStatus(ctx(member(OWNER, "dono")), "111", "ACTIVE")).rejects.toThrow("O objeto não é do tipo registrado no AdsForge.");
    expect(posts()).toEqual([]);
  });

  it("budget: sends in minor units of the account currency; a type the object does not use, an ad or an invalid value are rejected", async () => {
    expect(await updateBudget(ctx(member(OWNER, "dono")), "111", "daily", 50.5)).toEqual({ id_facebook: "111", tipo: "daily", valor: 50.5, unidades_menores: 5050 });
    expect(posts()).toEqual([["tok-a", "111", { method: "POST", params: { daily_budget: 5050 }, appSecret: undefined, proxy: meta.proxy }]]);
    expect(store.tables.activity_log[0]).toMatchObject({ action: "campanha.orcamento", target_type: "campaign", result: "ok", detail: { kind: "daily", amount: 50.5, origem: "mcp" } });
    await expect(updateBudget(ctx(member(OWNER, "dono")), "111", "lifetime", 50)).rejects.toThrow("Este item usa orçamento diário, não vitalício.");
    await expect(updateBudget(ctx(member(OWNER, "dono")), "111", "daily", 0)).rejects.toThrow("Informe um valor maior que zero.");
    await expect(updateBudget(ctx(member(OWNER, "dono")), "112", "daily", 10)).rejects.toThrow("Só campanhas e conjuntos têm orçamento.");
    expect(posts()).toHaveLength(1);
  });

  it("rate limit on the least used app moves to the next active app (withAppFallback)", async () => {
    const base = meta.graph.getMockImplementation()!;
    meta.graph.mockImplementation(async (token: string, id: string, o?: { method?: string }) => {
      if (token === "tok-a") throw new MetaError("limite", 17, "rate_limit", "limite");
      return base(token, id, o);
    });
    await changeStatus(ctx(member(OWNER, "dono")), "111", "PAUSED");
    expect(posts().map((c) => c[0])).toEqual(["tok-b"]);
    expect(store.tables.connection_apps.find((a) => a.id === "app-a")!.last_error).toMatch(/rate limit/);
  });
});

describe("/api/mcp route: write", () => {
  const call = async (auth: string, name: string, args: unknown) => {
    const { POST } = await import("@/app/api/mcp/route");
    return (await readBody(await POST(rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } }, auth)))).result;
  };

  it("a read-only key lacks the write tools; the write key has them, annotated as write", async () => {
    const { POST } = await import("@/app/api/mcp/route");
    const toolsOf = async (auth: string) => (await readBody(await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, auth)))).result.tools as { name: string; annotations: Record<string, boolean> }[];
    expect((await toolsOf(`Bearer ${KEY}`)).map((t) => t.name)).not.toContain("pausar_objeto");
    const writeTools = (await toolsOf(`Bearer ${WRITE_KEY}`)).filter((t) => ["pausar_objeto", "ativar_objeto", "alterar_orcamento"].includes(t.name));
    expect(writeTools).toHaveLength(3);
    for (const t of writeTools) expect(t.annotations).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true });
    const r = await call(`Bearer ${KEY}`, "pausar_objeto", { id: "120000000000111" });
    expect(r?.isError ?? true).toBe(true); // tool does not exist for this key
    expect(meta.graph).not.toHaveBeenCalled();
  });

  it("ativar_objeto without confirmar: true explains and does not call Meta; with confirmar it activates", async () => {
    const ID = "120000000000111"; // the tool only accepts ids in the Facebook format
    store.tables.bulk_items.find((i) => i.id === "i1")!.fb_id = ID;
    const base = meta.graph.getMockImplementation()!;
    meta.graph.mockImplementation(async (t: string, id: string, o?: { method?: string }) => base(t, id === ID ? "111" : id, o));
    const without = await call(`Bearer ${WRITE_KEY}`, "ativar_objeto", { id: ID });
    expect(without.isError).toBe(true);
    expect(without.content[0].text).toMatch(/confirmar: true/);
    expect(meta.graph).not.toHaveBeenCalled();
    const withConfirm = await call(`Bearer ${WRITE_KEY}`, "ativar_objeto", { id: ID, confirmar: true });
    expect(JSON.parse(withConfirm.content[0].text)).toEqual({ id_facebook: ID, status: "ACTIVE" });
    expect(posts()).toEqual([["tok-a", ID, { method: "POST", params: { status: "ACTIVE" }, appSecret: undefined, proxy: meta.proxy }]]);
    expect(store.tables.api_key_activity).toEqual([{ key_id: K3, tool: "ativar_objeto", result: "erro" }, { key_id: K3, tool: "ativar_objeto", result: "ok" }]);
  });
});
