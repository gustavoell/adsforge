import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Role } from "@/lib/auth/permissions";
import { hashChave, lerBearer } from "./chave";
import { ErroFerramenta, listarCampanhas, listarContas, listarLotes, resumoDashboard, verLote, type Membro } from "./dados";
import { alterarOrcamento, mudarStatus } from "./escrita";

export type Escopo = "leitura" | "escrita";
export type Sessao = { keyId: string; me: Membro; escopos: Escopo[] };
// tabela ainda não criada (migração 0022 pendente): PostgREST responde PGRST205 (ou 42P01 do Postgres)
const SEM_TABELA = new Set(["PGRST205", "42P01"]);

// Bearer -> sessão da chave. null = chave ausente, errada, revogada ou de quem deixou de ser membro (401).
export async function autenticar(db: SupabaseClient, authorization: string | null): Promise<Sessao | null | "sem-migracao"> {
  const chave = lerBearer(authorization);
  if (!chave) return null;
  const buscar = (cols: string) => db.from("api_keys").select(cols).eq("key_hash", hashChave(chave)).is("revoked_at", null).maybeSingle<{ id: string; user_id: string; scopes?: Escopo[] }>();
  let { data: k, error } = await buscar("id,user_id,scopes");
  if (error?.code === "42703") ({ data: k, error } = await buscar("id,user_id")); // migração 0030 pendente: toda chave só lê
  if (error) return SEM_TABELA.has(error.code) ? "sem-migracao" : null;
  if (!k) return null;
  const [{ data: m }, { data: contas }] = await Promise.all([
    db.from("members").select("role").eq("user_id", k.user_id).maybeSingle(),
    db.from("member_accounts").select("ad_account_id").eq("user_id", k.user_id),
  ]);
  if (!m) return null;
  return {
    keyId: k.id,
    me: { userId: k.user_id, role: m.role as Role, allowedAccountIds: new Set((contas ?? []).map((r) => r.ad_account_id as string)) },
    escopos: k.scopes?.includes("escrita") ? ["leitura", "escrita"] : ["leitura"],
  };
}

// falha no registro nunca derruba a resposta
async function registrar(db: SupabaseClient, keyId: string, tool: string, result: "ok" | "erro") {
  const { error } = await db.from("api_key_activity").insert({ key_id: keyId, tool, result });
  if (error) console.error("mcp atividade:", error.message);
}

export const marcarUso = (db: SupabaseClient, keyId: string) =>
  db.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", keyId).then(({ error }) => { if (error) console.error("mcp último uso:", error.message); });

type Resultado = { content: { type: "text"; text: string }[]; isError?: boolean };

// roda a leitura, grava a atividade e devolve o JSON como texto (erro inesperado vira mensagem genérica)
export async function executar(db: SupabaseClient, keyId: string, tool: string, fn: () => Promise<unknown>): Promise<Resultado> {
  try {
    const out = await fn();
    await registrar(db, keyId, tool, "ok");
    return { content: [{ type: "text", text: JSON.stringify(out) }] };
  } catch (e) {
    if (!(e instanceof ErroFerramenta)) console.error(`mcp ${tool}:`, e);
    await registrar(db, keyId, tool, "erro");
    return { isError: true, content: [{ type: "text", text: e instanceof ErroFerramenta ? e.message : "Não foi possível ler os dados agora." }] };
  }
}

const STATUS_LOTE = ["draft", "publishing", "queued", "running", "done", "partial", "failed", "canceled"] as const;
const leitura = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
// mudam o estado de objetos na Meta (entrega e gasto): repetir com os mesmos argumentos não muda mais nada
const escrita = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true };
const idFacebook = z.string().regex(/^\d{5,25}$/, "Use o id do Facebook (só dígitos).");

// um servidor por requisição, preso à chave que chamou; as ferramentas de escrita só existem para chaves com escopo "escrita"
export function criarServidor(db: SupabaseClient, { keyId, me, escopos }: Sessao): McpServer {
  const server = new McpServer({ name: "adsforge", version: "1.0.0" });
  const rodar = (tool: string, fn: () => Promise<unknown>) => executar(db, keyId, tool, fn);

  server.registerTool("listar_contas", {
    title: "Listar contas de anúncio",
    description: "Contas de anúncio da Meta que você pode ver no AdsForge, com status, moeda, fuso e se você pode agir nelas.",
    inputSchema: z.object({ incluir_arquivadas: z.boolean().optional().describe("Inclui as contas arquivadas (padrão: não).") }),
    annotations: leitura,
  }, async ({ incluir_arquivadas }) => rodar("listar_contas", () => listarContas(db, me, { incluirArquivadas: incluir_arquivadas })));

  server.registerTool("listar_lotes", {
    title: "Listar lotes da fila",
    description: "Lotes de publicação da Fila do AdsForge (mais recentes primeiro) com status e contagem de itens concluídos e com falha.",
    inputSchema: z.object({
      status: z.array(z.enum(STATUS_LOTE)).optional().describe("Filtra pelos status do lote."),
      limite: z.number().int().min(1).max(200).optional().describe("Quantos lotes (1 a 200, padrão 50)."),
      incluir_lixeira: z.boolean().optional().describe("Inclui os lotes da lixeira (padrão: não)."),
    }),
    annotations: leitura,
  }, async ({ status, limite, incluir_lixeira }) => rodar("listar_lotes", () => listarLotes(db, me, { status, limite, incluirLixeira: incluir_lixeira })));

  server.registerTool("ver_lote", {
    title: "Ver um lote",
    description: "Detalhe de um lote da Fila: campanhas, conjuntos e anúncios com status, id do Facebook e erro (até 1000 itens).",
    inputSchema: z.object({ id: z.uuid().describe("id do lote (veja listar_lotes).") }),
    annotations: leitura,
  }, async ({ id }) => rodar("ver_lote", () => verLote(db, me, id)));

  server.registerTool("listar_campanhas", {
    title: "Listar campanhas publicadas",
    description: "Campanhas que o AdsForge publicou na Meta (mais recentes primeiro), com o id do Facebook, a conta e o lote.",
    inputSchema: z.object({
      conta: z.uuid().optional().describe("Só desta conta (id do AdsForge, veja listar_contas)."),
      limite: z.number().int().min(1).max(500).optional().describe("Quantas campanhas (1 a 500, padrão 100)."),
    }),
    annotations: leitura,
  }, async ({ conta, limite }) => rodar("listar_campanhas", () => listarCampanhas(db, me, { conta, limite })));

  server.registerTool("resumo_dashboard", {
    title: "Resumo do Dashboard",
    description: "Métricas do Dashboard: contas ativas e com problema, produtividade (hoje e 7 dias), taxa de aprovação, lotes na fila e alertas.",
    inputSchema: z.object({}),
    annotations: leitura,
  }, async () => rodar("resumo_dashboard", () => resumoDashboard(db, me)));

  if (!escopos.includes("escrita")) return server;
  const ctx = { db, me, keyId };
  const objeto = idFacebook.describe("id do Facebook da campanha, do conjunto ou do anúncio publicado pelo AdsForge (veja listar_campanhas e ver_lote).");

  server.registerTool("pausar_objeto", {
    title: "Pausar campanha, conjunto ou anúncio",
    description: "Pausa na Meta uma campanha, um conjunto ou um anúncio publicado pelo AdsForge. Exige permissão de ação na conta.",
    inputSchema: z.object({ id: objeto }),
    annotations: escrita,
  }, async ({ id }) => rodar("pausar_objeto", () => mudarStatus(ctx, id, "PAUSED")));

  server.registerTool("ativar_objeto", {
    title: "Ativar campanha, conjunto ou anúncio",
    description: "Ativa na Meta uma campanha, um conjunto ou um anúncio publicado pelo AdsForge; ativar começa a gastar. Só roda com confirmar: true, depois de o usuário confirmar explicitamente.",
    inputSchema: z.object({
      id: objeto,
      confirmar: z.boolean().optional().describe("Precisa ser true: confirma que o usuário pediu para ativar este objeto."),
    }),
    annotations: escrita,
  }, async ({ id, confirmar }) => rodar("ativar_objeto", async () => {
    if (confirmar !== true) throw new ErroFerramenta("Ativar começa a gastar: confirme com o usuário e chame de novo com confirmar: true. Nada foi alterado.");
    return mudarStatus(ctx, id, "ACTIVE");
  }));

  server.registerTool("alterar_orcamento", {
    title: "Alterar orçamento",
    description: "Troca o orçamento diário ou vitalício de uma campanha com orçamento de campanha (CBO) ou de um conjunto com orçamento próprio (ABO), na moeda da conta.",
    inputSchema: z.object({
      id: idFacebook.describe("id do Facebook da campanha ou do conjunto publicado pelo AdsForge."),
      tipo: z.enum(["daily", "lifetime"]).describe("daily = diário, lifetime = vitalício; precisa ser o tipo que o objeto já usa."),
      valor: z.number().positive().describe("Novo orçamento na moeda da conta (ex.: 50.5 = R$ 50,50)."),
    }),
    annotations: escrita,
  }, async ({ id, tipo, valor }) => rodar("alterar_orcamento", () => alterarOrcamento(ctx, id, tipo, valor)));

  return server;
}
