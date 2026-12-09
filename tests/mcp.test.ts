import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gerarChave, hashChave, lerBearer, nomeChave } from "@/lib/mcp/chave";
import { comandoClaudeCode, configMcp } from "@/lib/mcp/config";
import { listarCampanhas, listarContas, listarLotes, resumoDashboard, verLote, type Membro } from "@/lib/mcp/dados";
import { autenticar, executar } from "@/lib/mcp/servidor";
import { alterarOrcamento, mudarStatus } from "@/lib/mcp/escrita";
import { encrypt } from "@/lib/crypto";
import { MetaError } from "@/lib/meta/client";

// Meta e proxy falsos: a escrita sai pelo proxy da conexão, nunca direto
const meta = vi.hoisted(() => ({ graph: vi.fn(), proxy: { target: { protocol: "socks5", host: "proxy.exemplo", port: 1080 }, requireRemoteDns: true } }));
vi.mock("@/lib/meta/client", async (original) => ({ ...(await original<typeof import("@/lib/meta/client")>()), graph: meta.graph }));
vi.mock("@/lib/proxy/resolve", () => ({ loadConnectionProxyById: vi.fn(async () => meta.proxy) }));

// ---------- Supabase falso: filtra linhas em memória; caminho "a.b" entra no recurso embutido (como o !inner do PostgREST) ----------
type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => ({ tabelas: {} as Record<string, Record<string, unknown>[]>, semTabela: new Set<string>() }));

function valores(r: unknown, caminho: string[]): unknown[] {
  if (!caminho.length) return [r];
  if (Array.isArray(r)) return r.flatMap((x) => valores(x, caminho));
  return r && typeof r === "object" ? valores((r as Linha)[caminho[0]], caminho.slice(1)) : [undefined];
}
function falso(): SupabaseClient {
  const from = (tabela: string) => {
    const filtros: ((r: Linha) => boolean)[] = [];
    let head = false, um = false, lim = Infinity, ordem: [string, boolean] | null = null, mudanca: Linha | null = null, novo: Linha | null = null;
    const f = (col: string, p: (v: unknown) => boolean) => { filtros.push((r) => valores(r, col.split(".")).some(p)); return b; };
    const b = {
      select: (_c?: string, o?: { head?: boolean }) => { head = !!o?.head; return b; },
      eq: (c: string, v: unknown) => f(c, (x) => x === v),
      in: (c: string, v: unknown[]) => f(c, (x) => v.includes(x)),
      is: (c: string, v: null) => f(c, (x) => (x ?? null) === v),
      gt: (c: string, v: number) => f(c, (x) => (x as number) > v),
      gte: (c: string, v: string) => f(c, (x) => typeof x === "string" && x >= v),
      not: (c: string, _op: "is", v: null) => f(c, (x) => (x ?? null) !== v),
      order: (c: string, o?: { ascending?: boolean }) => { ordem = [c, o?.ascending !== false]; return b; },
      limit: (n: number, o?: { referencedTable?: string }) => { if (!o) lim = n; return b; },
      maybeSingle: () => { um = true; return b; },
      single: () => { um = true; return b; },
      insert: (r: Linha) => { novo = r; return b; },
      update: (r: Linha) => { mudanca = r; return b; },
      then: (ok: (r: unknown) => unknown, erro?: (e: unknown) => unknown) => Promise.resolve().then(() => {
        if (banco.semTabela.has(tabela)) return { data: null, count: null, error: { code: "PGRST205", message: `Could not find the table 'public.${tabela}'` } };
        const t = (banco.tabelas[tabela] ??= []);
        if (novo) { t.push(novo); return { data: null, error: null }; }
        let rows = t.filter((r) => filtros.every((p) => p(r)));
        if (mudanca) { rows.forEach((r) => Object.assign(r, mudanca)); return { data: null, error: null }; }
        if (ordem) { const [c, asc] = ordem; rows = [...rows].sort((x, y) => String(x[c] ?? "").localeCompare(String(y[c] ?? "")) * (asc ? 1 : -1)); }
        rows = rows.slice(0, lim);
        return head ? { data: null, count: rows.length, error: null } : { data: um ? (rows[0] ?? null) : rows, error: null };
      }).then(ok, erro),
    };
    return b;
  };
  return { from } as unknown as SupabaseClient;
}

// ---------- dados: A1 liberada ao gestor; A2 não ----------
const DONO = "d0000000-0000-4000-8000-000000000001", GESTOR = "d0000000-0000-4000-8000-000000000002", VISU = "d0000000-0000-4000-8000-000000000003";
const A1 = "a0000000-0000-4000-8000-000000000001", A2 = "a0000000-0000-4000-8000-000000000002";
const J1 = "b0000000-0000-4000-8000-000000000001", J2 = "b0000000-0000-4000-8000-000000000002", J3 = "b0000000-0000-4000-8000-000000000003", J4 = "b0000000-0000-4000-8000-000000000004";
const K1 = "c0000000-0000-4000-8000-000000000001", K2 = "c0000000-0000-4000-8000-000000000002";
const AGORA = new Date("2026-12-05T15:00:00Z");
const K3 = "c0000000-0000-4000-8000-000000000003";
const CHAVE = `afk_${"x".repeat(43)}`, REVOGADA = `afk_${"y".repeat(43)}`, ESCRITA = `afk_${"w".repeat(43)}`;
const eu = (userId: string, role: Membro["role"], contas: string[] = []): Membro => ({ userId, role, allowedAccountIds: new Set(contas) });

function popular() {
  const jobs: Linha[] = [
    { id: J1, name: "Lote A1", status: "partial", total: 3, done: 2, failed: 1, created_by: DONO, created_at: "2026-12-05T13:00:00Z", deleted_at: null, config: { segredo: "não sai" } },
    { id: J2, name: "Lote A2", status: "running", total: 1, done: 0, failed: 0, created_by: DONO, created_at: "2026-12-05T12:00:00Z", deleted_at: null },
    { id: J3, name: "Rascunho do gestor", status: "draft", total: 0, done: 0, failed: 0, created_by: GESTOR, created_at: "2026-12-04T12:00:00Z", deleted_at: null },
    { id: J4, name: "Na lixeira", status: "done", total: 1, done: 1, failed: 0, created_by: DONO, created_at: "2026-12-01T12:00:00Z", deleted_at: "2026-12-02T12:00:00Z" },
  ];
  const itens: Linha[] = [
    { id: "i1", job_id: J1, ad_account_id: A1, level: "campaign", parent_id: null, seq: 0, name: "Camp A1", status: "done", fb_id: "111", error: null, started_at: "2026-12-05T13:01:00Z", payload: { token: "nunca" } },
    { id: "i2", job_id: J1, ad_account_id: A1, level: "ad", parent_id: "i1", seq: 1, name: "Ad ok", status: "done", fb_id: "112", error: null, started_at: "2026-12-05T13:02:00Z" },
    { id: "i3", job_id: J1, ad_account_id: A1, level: "ad", parent_id: "i1", seq: 2, name: "Ad ruim", status: "failed", fb_id: null, error: "Criativo recusado", started_at: "2026-12-05T13:03:00Z" },
    { id: "i4", job_id: J2, ad_account_id: A2, level: "campaign", parent_id: null, seq: 0, name: "Camp A2", status: "done", fb_id: "221", error: null, started_at: "2026-12-05T12:01:00Z" },
    { id: "i5", job_id: J4, ad_account_id: A1, level: "campaign", parent_id: null, seq: 0, name: "Camp apagada", status: "done", fb_id: "331", error: null, started_at: "2026-12-01T12:01:00Z" },
  ];
  // recursos embutidos que o PostgREST montaria
  for (const j of jobs) j.bulk_items = itens.filter((i) => i.job_id === j.id).map((i) => ({ ad_account_id: i.ad_account_id }));
  for (const i of itens) i.bulk_jobs = { deleted_at: jobs.find((j) => j.id === i.job_id)!.deleted_at };
  banco.semTabela = new Set();
  banco.tabelas = {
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
    bulk_jobs: jobs, bulk_items: itens,
    members: [{ user_id: DONO, role: "dono", name: "Dona" }, { user_id: GESTOR, role: "gestor", name: "Gil" }, { user_id: VISU, role: "visualizador", name: "Vera" }],
    member_accounts: [{ user_id: GESTOR, ad_account_id: A1 }, { user_id: VISU, ad_account_id: A1 }],
    api_keys: [
      { id: K1, user_id: GESTOR, key_hash: hashChave(CHAVE), revoked_at: null, last_used_at: null },
      { id: K2, user_id: GESTOR, key_hash: hashChave(REVOGADA), revoked_at: "2026-12-01T00:00:00Z", last_used_at: null },
      { id: K3, user_id: DONO, key_hash: hashChave(ESCRITA), revoked_at: null, last_used_at: null, scopes: ["leitura", "escrita"] },
    ],
    api_key_activity: [],
  };
}
beforeEach(() => {
  popular();
  meta.graph.mockReset();
  // GET devolve o nó como a Meta: conta, campo do nível e orçamento; POST confirma
  meta.graph.mockImplementation(async (_token: string, id: string, o?: { method?: string }) => {
    if (o?.method === "POST") return { success: true };
    if (id === "111") return { account_id: "1", objective: "OUTCOME_SALES", status: "PAUSED", daily_budget: "5000" };
    if (id === "112") return { account_id: "1", adset_id: "999", status: "ACTIVE" };
    if (id === "221") return { account_id: "2", objective: "OUTCOME_SALES", status: "ACTIVE", daily_budget: "1000" };
    throw new Error(`nó inesperado ${id}`);
  });
});

describe("chave de acesso", () => {
  it("gera afk_ + 43 caracteres, guarda o sha256 hex e o prefixo; cada chave é diferente", () => {
    const a = gerarChave(), b = gerarChave();
    expect(a.chave).toMatch(/^afk_[A-Za-z0-9_-]{43}$/);
    expect(a.hash).toBe(createHash("sha256").update(a.chave).digest("hex"));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.prefixo).toBe(a.chave.slice(0, 8));
    expect(a.chave).not.toBe(b.chave);
  });
  it("lê só 'Bearer <chave no formato>'", () => {
    expect(lerBearer(`Bearer ${CHAVE}`)).toBe(CHAVE);
    expect(lerBearer(`bearer  ${CHAVE} `)).toBe(CHAVE);
    for (const h of [null, "", CHAVE, `Basic ${CHAVE}`, "Bearer afk_curta", `Bearer ${CHAVE}x`, `Bearer ${CHAVE} extra`]) expect(lerBearer(h)).toBeNull();
  });
  it("nome de 1 a 60 caracteres, sem espaços nas pontas", () => {
    expect(nomeChave.parse("  Claude  ")).toBe("Claude");
    expect(nomeChave.safeParse("   ").success).toBe(false);
    expect(nomeChave.safeParse("x".repeat(61)).success).toBe(false);
  });
  it("configuração do assistente com a URL real e a chave (ou o marcador)", () => {
    const url = "https://adsforge.exemplo/api/mcp";
    expect(JSON.parse(configMcp(url, CHAVE))).toEqual({ mcpServers: { adsforge: { type: "http", url, headers: { Authorization: `Bearer ${CHAVE}` } } } });
    expect(configMcp(url)).toContain("Bearer SUA_CHAVE");
    expect(comandoClaudeCode(url, CHAVE)).toBe(`claude mcp add --transport http adsforge ${url} --header "Authorization: Bearer ${CHAVE}"`);
  });
});

describe("autenticar", () => {
  it("chave certa vira a sessão do dono da chave, com papel e contas", async () => {
    const s = await autenticar(falso(), `Bearer ${CHAVE}`);
    expect(s).toEqual({ keyId: K1, me: { userId: GESTOR, role: "gestor", allowedAccountIds: new Set([A1]) }, escopos: ["leitura"] });
    expect(await autenticar(falso(), `Bearer ${ESCRITA}`)).toMatchObject({ keyId: K3, escopos: ["leitura", "escrita"] });
  });
  it("sem chave, chave errada, revogada ou de ex-membro: null", async () => {
    expect(await autenticar(falso(), null)).toBeNull();
    expect(await autenticar(falso(), `Bearer afk_${"z".repeat(43)}`)).toBeNull();
    expect(await autenticar(falso(), `Bearer ${REVOGADA}`)).toBeNull();
    banco.tabelas.members = banco.tabelas.members.filter((m) => m.user_id !== GESTOR);
    expect(await autenticar(falso(), `Bearer ${CHAVE}`)).toBeNull();
  });
  it("sem a migração 0022: avisa em vez de quebrar", async () => {
    banco.semTabela.add("api_keys");
    expect(await autenticar(falso(), `Bearer ${CHAVE}`)).toBe("sem-migracao");
  });
});

describe("ferramentas: recorte por papel e formato", () => {
  it("listar_contas: dono vê todas; gestor e visualizador só as liberadas; pode_agir segue canAct", async () => {
    expect((await listarContas(falso(), eu(DONO, "dono"))).contas.map((c) => [c.nome, c.pode_agir])).toEqual([["Conta Dois", true], ["Loja", true]]); // ordem pelo nome do Facebook
    expect(await listarContas(falso(), eu(GESTOR, "gestor", [A1]))).toEqual({
      contas: [{ id: A1, nome: "Loja", nome_facebook: "Conta Um", id_facebook: "act_1", moeda: "BRL", fuso: "America/Sao_Paulo", status: "ativa", pagamento: "Cartão", arquivada: false, ultima_sincronizacao: null, pode_agir: true }],
    });
    expect((await listarContas(falso(), eu(VISU, "visualizador", [A1]))).contas.map((c) => c.pode_agir)).toEqual([false]);
    expect((await listarContas(falso(), eu(GESTOR, "gestor"))).contas).toEqual([]);
  });

  it("listar_lotes: gestor vê os seus e os das contas liberadas; lixeira só quando pede", async () => {
    const dono = await listarLotes(falso(), eu(DONO, "dono"));
    expect(dono.lotes.map((l) => l.id)).toEqual([J1, J2, J3]);
    expect(dono.lotes[0]).toEqual({ id: J1, nome: "Lote A1", status: "partial", total: 3, concluidos: 2, falhas: 1, criado_em: "2026-12-05T13:00:00Z", na_lixeira: false });
    expect((await listarLotes(falso(), eu(GESTOR, "gestor", [A1]))).lotes.map((l) => l.id)).toEqual([J1, J3]);
    expect((await listarLotes(falso(), eu(GESTOR, "gestor", [A1]), { incluirLixeira: true })).lotes.map((l) => l.id)).toEqual([J1, J3, J4]);
    expect((await listarLotes(falso(), eu(DONO, "dono"), { status: ["running"] })).lotes.map((l) => l.id)).toEqual([J2]);
  });

  it("ver_lote: itens sem payload; lote de conta não liberada não existe para o gestor", async () => {
    const r = await verLote(falso(), eu(GESTOR, "gestor", [A1]), J1);
    expect(r.lote.id).toBe(J1);
    expect(r.itens).toEqual([
      { id: "i1", nivel: "campaign", pai: null, nome: "Camp A1", status: "done", id_facebook: "111", erro: null, conta: A1 },
      { id: "i2", nivel: "ad", pai: "i1", nome: "Ad ok", status: "done", id_facebook: "112", erro: null, conta: A1 },
      { id: "i3", nivel: "ad", pai: "i1", nome: "Ad ruim", status: "failed", id_facebook: null, erro: "Criativo recusado", conta: A1 },
    ]);
    expect(JSON.stringify(r)).not.toMatch(/nunca|segredo/);
    await expect(verLote(falso(), eu(GESTOR, "gestor", [A1]), J2)).rejects.toThrow("Lote não encontrado.");
    expect((await verLote(falso(), eu(GESTOR, "gestor", [A1]), J3)).itens).toEqual([]); // rascunho dele, sem itens
    expect((await verLote(falso(), eu(DONO, "dono"), J2)).itens).toHaveLength(1);
  });

  it("listar_campanhas: as publicadas nas contas visíveis; conta não liberada é recusada", async () => {
    expect(await listarCampanhas(falso(), eu(GESTOR, "gestor", [A1]))).toEqual({
      campanhas: [
        { id_facebook: "111", nome: "Camp A1", conta: A1, nome_conta: "Loja", lote: J1, criada_em: "2026-12-05T13:01:00Z" },
        { id_facebook: "331", nome: "Camp apagada", conta: A1, nome_conta: "Loja", lote: J4, criada_em: "2026-12-01T12:01:00Z" },
      ],
    });
    expect((await listarCampanhas(falso(), eu(DONO, "dono"), { conta: A2 })).campanhas.map((c) => c.id_facebook)).toEqual(["221"]);
    await expect(listarCampanhas(falso(), eu(GESTOR, "gestor", [A1]), { conta: A2 })).rejects.toThrow("Conta não encontrada.");
  });

  it("resumo_dashboard: números do Dashboard recortados pelas contas", async () => {
    expect(await resumoDashboard(falso(), eu(DONO, "dono"), AGORA)).toEqual({
      contas: { ativas: 1, total: 2, com_problema: 1 },
      produtividade: { campanhas_hoje: 2, anuncios_hoje: 1, campanhas_7_dias: 2 },
      aprovacao: { taxa_percentual: 50, anuncios_criados: 1, anuncios_com_falha: 1 },
      lotes_na_fila: 1,
      alertas: [{ tipo: "erro", texto: "1 conta com problema" }, { tipo: "aviso", texto: "1 lote com falha" }],
    });
    const g = await resumoDashboard(falso(), eu(GESTOR, "gestor", [A1]), AGORA);
    expect(g.contas).toEqual({ ativas: 1, total: 1, com_problema: 0 });
    expect(g.produtividade.campanhas_hoje).toBe(1);
    expect(g.lotes_na_fila).toBe(0);
  });

  it("executar grava a atividade (ok e erro) e não vaza o erro interno", async () => {
    const db = falso();
    const ok = await executar(db, K1, "listar_contas", () => listarContas(db, eu(GESTOR, "gestor", [A1])));
    expect(ok.isError).toBeUndefined();
    expect(JSON.parse(ok.content[0].text).contas).toHaveLength(1);
    const ruim = await executar(db, K1, "ver_lote", () => verLote(db, eu(GESTOR, "gestor", [A1]), J2));
    expect(ruim).toEqual({ isError: true, content: [{ type: "text", text: "Lote não encontrado." }] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const interno = await executar(db, K1, "resumo_dashboard", async () => { throw new Error("relation x senha=123"); });
    expect(interno.content[0].text).toBe("Não foi possível ler os dados agora.");
    expect(banco.tabelas.api_key_activity).toEqual([
      { key_id: K1, tool: "listar_contas", result: "ok" }, { key_id: K1, tool: "ver_lote", result: "erro" }, { key_id: K1, tool: "resumo_dashboard", result: "erro" },
    ]);
  });
});

// ---------- rota /api/mcp de ponta a ponta, com o SDK do MCP ----------
vi.mock("@/lib/supabase/admin", () => ({ admin: () => falso() }));

const rpc = (corpo: unknown, auth?: string) => new Request("http://localhost/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...(auth ? { authorization: auth } : {}) },
  body: JSON.stringify(corpo),
});

// clientes 2025 recebem a resposta em SSE (event: message / data: {...})
const corpo = async (r: Response) => { const t = await r.text(); return JSON.parse(t.startsWith("{") ? t : /^data: (.*)$/m.exec(t)![1]); };

describe("rota /api/mcp", () => {
  it("401 sem chave, com chave errada ou revogada (com WWW-Authenticate)", async () => {
    const { POST } = await import("@/app/api/mcp/route");
    for (const auth of [undefined, "Bearer afk_errada", `Bearer afk_${"z".repeat(43)}`, `Bearer ${REVOGADA}`]) {
      const r = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, auth));
      expect(r.status).toBe(401);
      expect(r.headers.get("www-authenticate")).toMatch(/^Bearer/);
    }
    expect(banco.tabelas.api_key_activity).toEqual([]);
  });

  it("503 com aviso da migração 0022 quando a tabela não existe", async () => {
    banco.semTabela.add("api_keys");
    const { POST } = await import("@/app/api/mcp/route");
    const r = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, `Bearer ${CHAVE}`));
    expect(r.status).toBe(503);
    expect((await r.json()).error).toContain("0022");
  });

  it("chave válida: lista as 5 ferramentas de leitura, chama uma, grava atividade e último uso", async () => {
    const { POST } = await import("@/app/api/mcp/route");
    const lista = await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, `Bearer ${CHAVE}`));
    expect(lista.status).toBe(200);
    const tools = (await corpo(lista)).result.tools as { name: string; annotations?: { readOnlyHint?: boolean } }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["listar_campanhas", "listar_contas", "listar_lotes", "resumo_dashboard", "ver_lote"]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);

    const r = await POST(rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "listar_lotes", arguments: {} } }, `Bearer ${CHAVE}`));
    const res = (await corpo(r)).result;
    expect(JSON.parse(res.content[0].text).lotes.map((l: { id: string }) => l.id)).toEqual([J1, J3]); // a chave é do gestor (A1)
    expect(banco.tabelas.api_key_activity).toEqual([{ key_id: K1, tool: "listar_lotes", result: "ok" }]);
    expect(banco.tabelas.api_keys.find((k) => k.id === K1)!.last_used_at).toEqual(expect.any(String));
  });
});

// ---------- escrita: só chaves com escopo "escrita"; papel, canAct e a conta segundo a Meta antes de mudar algo ----------
const posts = () => meta.graph.mock.calls.filter((c) => c[2]?.method === "POST");

describe("ferramentas de escrita", () => {
  const ctx = (me: Membro) => ({ db: falso(), me, keyId: K3 });

  it("pausar: confere o nó na Meta pelo proxy da conexão, manda PAUSED e registra no histórico com origem mcp", async () => {
    expect(await mudarStatus(ctx(eu(GESTOR, "gestor", [A1])), "112", "PAUSED")).toEqual({ id_facebook: "112", status: "PAUSED" });
    expect(meta.graph.mock.calls).toEqual([
      ["tok-a", "112", { params: { fields: "account_id,adset_id,status" }, appSecret: undefined, proxy: meta.proxy }],
      ["tok-a", "112", { method: "POST", params: { status: "PAUSED" }, appSecret: undefined, proxy: meta.proxy }],
    ]);
    expect(banco.tabelas.activity_log).toEqual([{
      user_id: GESTOR, actor_name: "Gil", action: "campanha.status", target_type: "ad", target_id: "112", result: "ok",
      detail: { accountId: A1, status: "PAUSED", origem: "mcp", chave: K3 },
    }]);
  });

  it("dono de chave visualizador, conta sem canAct ou objeto que o AdsForge não publicou: recusa sem chamar a Meta", async () => {
    await expect(mudarStatus(ctx(eu(VISU, "visualizador", [A1])), "111", "PAUSED")).rejects.toThrow("Você não tem permissão para esta ação.");
    await expect(mudarStatus(ctx(eu(GESTOR, "gestor", [A1])), "221", "PAUSED")).rejects.toThrow(/Objeto não encontrado/); // A2 não liberada
    await expect(mudarStatus(ctx(eu(DONO, "dono")), "77777", "PAUSED")).rejects.toThrow(/Objeto não encontrado/);
    expect(meta.graph).not.toHaveBeenCalled();
    expect(banco.tabelas.activity_log.map((l) => [l.user_id, l.result])).toEqual([[VISU, "erro"], [GESTOR, "erro"], [DONO, "erro"]]);
  });

  it("objeto de lote de teste/aquecimento não é ativado, mas pode ser pausado", async () => {
    banco.tabelas.bulk_items.find((i) => i.id === "i1")!.bulk_jobs = { deleted_at: null, is_warmup_test: true };
    await expect(mudarStatus(ctx(eu(DONO, "dono")), "111", "ACTIVE")).rejects.toThrow(/teste\/aquecimento/);
    expect(meta.graph).not.toHaveBeenCalled();
    await mudarStatus(ctx(eu(DONO, "dono")), "111", "PAUSED");
    expect(posts()).toEqual([["tok-a", "111", { method: "POST", params: { status: "PAUSED" }, appSecret: undefined, proxy: meta.proxy }]]);
  });

  it("objeto que a Meta diz ser de outra conta ou de outro nível não é alterado", async () => {
    meta.graph.mockImplementation(async (_t: string, _id: string, o?: { method?: string }) => (o?.method === "POST" ? {} : { account_id: "2", objective: "OUTCOME_SALES" }));
    await expect(mudarStatus(ctx(eu(DONO, "dono")), "111", "ACTIVE")).rejects.toThrow("Este objeto não pertence à conta registrada no AdsForge.");
    meta.graph.mockImplementation(async (_t: string, _id: string, o?: { method?: string }) => (o?.method === "POST" ? {} : { account_id: "1", status: "PAUSED" }));
    await expect(mudarStatus(ctx(eu(DONO, "dono")), "111", "ACTIVE")).rejects.toThrow("O objeto não é do tipo registrado no AdsForge.");
    expect(posts()).toEqual([]);
  });

  it("orçamento: manda em unidades menores da moeda da conta; tipo que o objeto não usa, anúncio ou valor inválido são recusados", async () => {
    expect(await alterarOrcamento(ctx(eu(DONO, "dono")), "111", "daily", 50.5)).toEqual({ id_facebook: "111", tipo: "daily", valor: 50.5, unidades_menores: 5050 });
    expect(posts()).toEqual([["tok-a", "111", { method: "POST", params: { daily_budget: 5050 }, appSecret: undefined, proxy: meta.proxy }]]);
    expect(banco.tabelas.activity_log[0]).toMatchObject({ action: "campanha.orcamento", target_type: "campaign", result: "ok", detail: { kind: "daily", amount: 50.5, origem: "mcp" } });
    await expect(alterarOrcamento(ctx(eu(DONO, "dono")), "111", "lifetime", 50)).rejects.toThrow("Este item usa orçamento diário, não vitalício.");
    await expect(alterarOrcamento(ctx(eu(DONO, "dono")), "111", "daily", 0)).rejects.toThrow("Informe um valor maior que zero.");
    await expect(alterarOrcamento(ctx(eu(DONO, "dono")), "112", "daily", 10)).rejects.toThrow("Só campanhas e conjuntos têm orçamento.");
    expect(posts()).toHaveLength(1);
  });

  it("rate limit no app menos usado passa para o próximo app ativo (withAppFallback)", async () => {
    const base = meta.graph.getMockImplementation()!;
    meta.graph.mockImplementation(async (token: string, id: string, o?: { method?: string }) => {
      if (token === "tok-a") throw new MetaError("limite", 17, "rate_limit", "limite");
      return base(token, id, o);
    });
    await mudarStatus(ctx(eu(DONO, "dono")), "111", "PAUSED");
    expect(posts().map((c) => c[0])).toEqual(["tok-b"]);
    expect(banco.tabelas.connection_apps.find((a) => a.id === "app-a")!.last_error).toMatch(/rate limit/);
  });
});

describe("rota /api/mcp: escrita", () => {
  const chamar = async (auth: string, name: string, args: unknown) => {
    const { POST } = await import("@/app/api/mcp/route");
    return (await corpo(await POST(rpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } }, auth)))).result;
  };

  it("chave só de leitura não tem as ferramentas de escrita; a com escrita tem, anotadas como escrita", async () => {
    const { POST } = await import("@/app/api/mcp/route");
    const ferramentas = async (auth: string) => (await corpo(await POST(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, auth)))).result.tools as { name: string; annotations: Record<string, boolean> }[];
    expect((await ferramentas(`Bearer ${CHAVE}`)).map((t) => t.name)).not.toContain("pausar_objeto");
    const escrita = (await ferramentas(`Bearer ${ESCRITA}`)).filter((t) => ["pausar_objeto", "ativar_objeto", "alterar_orcamento"].includes(t.name));
    expect(escrita).toHaveLength(3);
    for (const t of escrita) expect(t.annotations).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true });
    const r = await chamar(`Bearer ${CHAVE}`, "pausar_objeto", { id: "120000000000111" });
    expect(r?.isError ?? true).toBe(true); // ferramenta inexistente para esta chave
    expect(meta.graph).not.toHaveBeenCalled();
  });

  it("ativar_objeto sem confirmar: true explica e não chama a Meta; com confirmar ativa", async () => {
    const ID = "120000000000111"; // a ferramenta só aceita ids no formato do Facebook
    banco.tabelas.bulk_items.find((i) => i.id === "i1")!.fb_id = ID;
    const base = meta.graph.getMockImplementation()!;
    meta.graph.mockImplementation(async (t: string, id: string, o?: { method?: string }) => base(t, id === ID ? "111" : id, o));
    const sem = await chamar(`Bearer ${ESCRITA}`, "ativar_objeto", { id: ID });
    expect(sem.isError).toBe(true);
    expect(sem.content[0].text).toMatch(/confirmar: true/);
    expect(meta.graph).not.toHaveBeenCalled();
    const com = await chamar(`Bearer ${ESCRITA}`, "ativar_objeto", { id: ID, confirmar: true });
    expect(JSON.parse(com.content[0].text)).toEqual({ id_facebook: ID, status: "ACTIVE" });
    expect(posts()).toEqual([["tok-a", ID, { method: "POST", params: { status: "ACTIVE" }, appSecret: undefined, proxy: meta.proxy }]]);
    expect(banco.tabelas.api_key_activity).toEqual([{ key_id: K3, tool: "ativar_objeto", result: "erro" }, { key_id: K3, tool: "ativar_objeto", result: "ok" }]);
  });
});
