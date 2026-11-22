"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { MetaError } from "@/lib/meta/client";
import { addAppConnection, addSystemUser, buildLoginUrl, STATE_COOKIE } from "@/lib/meta/oauth";
import { syncAndLog } from "@/lib/meta/run-sync";
import { admin } from "@/lib/supabase/admin";

// toda ação reconfere no servidor que quem chama é dono
async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

function fim(erro?: string): never {
  revalidatePath("/conexoes");
  redirect(erro ? `/conexoes?erro=${encodeURIComponent(erro)}` : "/conexoes");
}

const msg = (e: unknown, padrao: string) => (e instanceof MetaError ? e.userMessage : padrao);

// também serve para reconectar um perfil (o callback reaproveita a conexão do mesmo usuário)
export async function conectarPerfil() {
  await requireDono();
  const state = randomBytes(32).toString("hex");
  (await cookies()).set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600,
    path: "/api/meta/oauth",
  });
  redirect(buildLoginUrl(state));
}

export type Resultado = { ok: true } | { ok: false; error: string };
const falha = (error: string): Resultado => ({ ok: false, error });

// também serve para reconectar: mesmo usuário + BM atualiza o token
export async function adicionarUsuarioSistema(input: { token: string; businessId: string }): Promise<Resultado> {
  const me = await requireDono();
  const p = z.object({ token: z.string().trim().min(10), businessId: z.string().trim().regex(/^\d+$/) }).safeParse(input);
  if (!p.success) return falha("Informe o token e o ID da BM (só números).");
  let id: string;
  try {
    id = (await addSystemUser(p.data.token, p.data.businessId, { createdBy: me.userId })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", erro: msg(e, "falha") } });
    return falha(msg(e, "Não foi possível validar o token e a BM."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "system_user" } });
  return concluir(id);
}

// "App do Facebook": App ID + App Secret + token (Graph API Explorer); o segredo nunca volta ao navegador
export async function adicionarApp(input: { appId: string; appSecret: string; token: string }): Promise<Resultado> {
  const me = await requireDono();
  const p = z.object({ appId: z.string().trim().regex(/^\d{5,25}$/), appSecret: z.string().trim().min(10).max(200), token: z.string().trim().min(10) }).safeParse(input);
  if (!p.success) return falha("Confira o App ID (só números), o App Secret e o token de acesso.");
  let id: string;
  try {
    id = (await addAppConnection(p.data, { createdBy: me.userId })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "app", erro: msg(e, "falha") } });
    return falha(msg(e, "Não foi possível validar o app e o token."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "app" } });
  return concluir(id);
}

async function concluir(id: string): Promise<Resultado> {
  const erro = await syncAndLog(id);
  revalidatePath("/conexoes");
  return erro ? falha(`Conexão salva, mas a sincronização falhou: ${erro}`) : { ok: true };
}

export async function renomearConexao(input: { id: string; name: string }): Promise<Resultado> {
  await requireDono();
  const p = z.object({ id: z.uuid(), name: z.string().trim().min(1).max(80) }).safeParse(input);
  if (!p.success) return falha("Informe um nome de até 80 caracteres.");
  const { error } = await admin().from("connections").update({ name: p.data.name }).eq("id", p.data.id);
  await logActivity({ action: "conexao.renomear", targetType: "connection", targetId: p.data.id, result: error ? "erro" : "ok" });
  if (error) return falha("Não foi possível renomear.");
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function sincronizar(fd: FormData) {
  await requireDono();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) fim("Dados inválidos.");
  fim(await syncAndLog(id.data));
}

export async function removerConexao(fd: FormData) {
  await requireDono();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) fim("Dados inválidos.");
  // só a conexão: contas ficam (connection_id vira null) e o histórico é preservado
  const { error } = await admin().from("connections").delete().eq("id", id.data);
  await logActivity({ action: "conexao.remover", targetType: "connection", targetId: id.data, result: error ? "erro" : "ok" });
  fim(error ? "Não foi possível remover a conexão." : undefined);
}
