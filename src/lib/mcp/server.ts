import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Role } from "@/lib/auth/permissions";
import { hashKey, readBearer } from "./api-key";
import { ToolError, listCampaigns, listAccounts, listJobs, dashboardSummary, getJobDetail, type McpMember } from "./data";
import { updateBudget, changeStatus } from "./write";

export type Scope = "leitura" | "escrita";
export type McpSession = { keyId: string; me: McpMember; scopes: Scope[] };
// table not created yet (migration 0022 pending): PostgREST answers PGRST205 (or Postgres' 42P01)
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);

// Bearer -> the key's session. null = key missing, wrong, revoked or belonging to someone who is no longer a member (401).
export async function authenticateKey(db: SupabaseClient, authorization: string | null): Promise<McpSession | null | "sem-migracao"> {
  const key = readBearer(authorization);
  if (!key) return null;
  const fetchKey = (cols: string) => db.from("api_keys").select(cols).eq("key_hash", hashKey(key)).is("revoked_at", null).maybeSingle<{ id: string; user_id: string; scopes?: Scope[] }>();
  let { data: k, error } = await fetchKey("id,user_id,scopes");
  if (error?.code === "42703") ({ data: k, error } = await fetchKey("id,user_id")); // migration 0030 pending: every key is read-only
  if (error) return MISSING_TABLE_CODES.has(error.code) ? "sem-migracao" : null;
  if (!k) return null;
  const [{ data: m }, { data: accountRows }] = await Promise.all([
    db.from("members").select("role").eq("user_id", k.user_id).maybeSingle(),
    db.from("member_accounts").select("ad_account_id").eq("user_id", k.user_id),
  ]);
  if (!m) return null;
  return {
    keyId: k.id,
    me: { userId: k.user_id, role: m.role as Role, allowedAccountIds: new Set((accountRows ?? []).map((r) => r.ad_account_id as string)) },
    scopes: k.scopes?.includes("escrita") ? ["leitura", "escrita"] : ["leitura"],
  };
}

// a logging failure never breaks the response
async function logToolCall(db: SupabaseClient, keyId: string, tool: string, result: "ok" | "erro") {
  const { error } = await db.from("api_key_activity").insert({ key_id: keyId, tool, result });
  if (error) console.error("mcp activity:", error.message);
}

export const markKeyUsed = (db: SupabaseClient, keyId: string) =>
  db.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyId).then(({ error }) => { if (error) console.error("mcp last use:", error.message); });

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

// runs the read, records the activity and returns the JSON as text (an unexpected error becomes a generic message)
export async function runTool(db: SupabaseClient, keyId: string, tool: string, fn: () => Promise<unknown>): Promise<ToolResult> {
  try {
    const out = await fn();
    await logToolCall(db, keyId, tool, "ok");
    return { content: [{ type: "text", text: JSON.stringify(out) }] };
  } catch (e) {
    if (!(e instanceof ToolError)) console.error(`mcp ${tool}:`, e);
    await logToolCall(db, keyId, tool, "erro");
    return { isError: true, content: [{ type: "text", text: e instanceof ToolError ? e.message : "Não foi possível ler os dados agora." }] };
  }
}

const JOB_STATUSES = ["draft", "publishing", "queued", "running", "done", "partial", "failed", "canceled"] as const;
const readAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// they change the state of objects at Meta (delivery and spend): repeating with the same arguments changes nothing else
const writeAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true };
const facebookId = z.string().regex(/^\d{5,25}$/, "Use o id do Facebook (só dígitos).");

// one server per request, bound to the calling key; write tools only exist for keys with the "escrita" scope
export function createMcpServer(db: SupabaseClient, { keyId, me, scopes }: McpSession): McpServer {
  const server = new McpServer({ name: "adsforge", version: "1.0.0" });
  const run = (tool: string, fn: () => Promise<unknown>) => runTool(db, keyId, tool, fn);

  server.registerTool("listar_contas", {
    title: "Listar contas de anúncio",
    description: "Contas de anúncio da Meta que você pode ver no AdsForge, com status, moeda, fuso e se você pode agir nelas.",
    inputSchema: z.object({ incluir_arquivadas: z.boolean().optional().describe("Inclui as contas arquivadas (padrão: não).") }),
    annotations: readAnnotations,
  }, async ({ incluir_arquivadas }) => run("listar_contas", () => listAccounts(db, me, { incluirArquivadas: incluir_arquivadas })));

  server.registerTool("listar_lotes", {
    title: "Listar lotes da fila",
    description: "Lotes de publicação da Fila do AdsForge (mais recentes primeiro) com status e contagem de itens concluídos e com falha.",
    inputSchema: z.object({
      status: z.array(z.enum(JOB_STATUSES)).optional().describe("Filtra pelos status do lote."),
      limite: z.number().int().min(1).max(200).optional().describe("Quantos lotes (1 a 200, padrão 50)."),
      incluir_lixeira: z.boolean().optional().describe("Inclui os lotes da lixeira (padrão: não)."),
    }),
    annotations: readAnnotations,
  }, async ({ status, limite, incluir_lixeira }) => run("listar_lotes", () => listJobs(db, me, { status, limite, incluirLixeira: incluir_lixeira })));

  server.registerTool("ver_lote", {
    title: "Ver um lote",
    description: "Detalhe de um lote da Fila: campanhas, conjuntos e anúncios com status, id do Facebook e erro (até 1000 itens).",
    inputSchema: z.object({ id: z.uuid().describe("id do lote (veja listar_lotes).") }),
    annotations: readAnnotations,
  }, async ({ id }) => run("ver_lote", () => getJobDetail(db, me, id)));

  server.registerTool("listar_campanhas", {
    title: "Listar campanhas publicadas",
    description: "Campanhas que o AdsForge publicou na Meta (mais recentes primeiro), com o id do Facebook, a conta e o lote.",
    inputSchema: z.object({
      conta: z.uuid().optional().describe("Só desta conta (id do AdsForge, veja listar_contas)."),
      limite: z.number().int().min(1).max(500).optional().describe("Quantas campanhas (1 a 500, padrão 100)."),
    }),
    annotations: readAnnotations,
  }, async ({ conta, limite }) => run("listar_campanhas", () => listCampaigns(db, me, { conta, limite })));

  server.registerTool("resumo_dashboard", {
    title: "Resumo do Dashboard",
    description: "Métricas do Dashboard: contas ativas e com problema, produtividade (hoje e 7 dias), taxa de aprovação, lotes na fila e alertas.",
    inputSchema: z.object({}),
    annotations: readAnnotations,
  }, async () => run("resumo_dashboard", () => dashboardSummary(db, me)));

  if (!scopes.includes("escrita")) return server;
  const ctx = { db, me, keyId };
  const objectId = facebookId.describe("id do Facebook da campanha, do conjunto ou do anúncio publicado pelo AdsForge (veja listar_campanhas e ver_lote).");

  server.registerTool("pausar_objeto", {
    title: "Pausar campanha, conjunto ou anúncio",
    description: "Pausa na Meta uma campanha, um conjunto ou um anúncio publicado pelo AdsForge. Exige permissão de ação na conta.",
    inputSchema: z.object({ id: objectId }),
    annotations: writeAnnotations,
  }, async ({ id }) => run("pausar_objeto", () => changeStatus(ctx, id, "PAUSED")));

  server.registerTool("ativar_objeto", {
    title: "Ativar campanha, conjunto ou anúncio",
    description: "Ativa na Meta uma campanha, um conjunto ou um anúncio publicado pelo AdsForge; ativar começa a gastar. Só roda com confirmar: true, depois de o usuário confirmar explicitamente.",
    inputSchema: z.object({
      id: objectId,
      confirmar: z.boolean().optional().describe("Precisa ser true: confirma que o usuário pediu para ativar este objeto."),
    }),
    annotations: writeAnnotations,
  }, async ({ id, confirmar }) => run("ativar_objeto", async () => {
    if (confirmar !== true) throw new ToolError("Ativar começa a gastar: confirme com o usuário e chame de novo com confirmar: true. Nada foi alterado.");
    return changeStatus(ctx, id, "ACTIVE");
  }));

  server.registerTool("alterar_orcamento", {
    title: "Alterar orçamento",
    description: "Troca o orçamento diário ou vitalício de uma campanha com orçamento de campanha (CBO) ou de um conjunto com orçamento próprio (ABO), na moeda da conta.",
    inputSchema: z.object({
      id: facebookId.describe("id do Facebook da campanha ou do conjunto publicado pelo AdsForge."),
      tipo: z.enum(["daily", "lifetime"]).describe("daily = diário, lifetime = vitalício; precisa ser o tipo que o objeto já usa."),
      valor: z.number().positive().describe("Novo orçamento na moeda da conta (ex.: 50.5 = R$ 50,50)."),
    }),
    annotations: writeAnnotations,
  }, async ({ id, tipo, valor }) => run("alterar_orcamento", () => updateBudget(ctx, id, tipo, valor)));

  return server;
}
