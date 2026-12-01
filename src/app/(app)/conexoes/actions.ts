"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graph } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";
import { addAppConnection, addSystemUser, buildLoginUrl, refreshToken, STATE_COOKIE } from "@/lib/meta/oauth";
import { syncAndLog } from "@/lib/meta/run-sync";
import { admin } from "@/lib/supabase/admin";
import type { CodigoErro } from "./erros";

// toda ação reconfere no servidor que quem chama é dono
async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

// a URL leva só um código (a tela traduz); o motivo de uma sincronização fica no cartão do perfil
function fim(erro?: CodigoErro): never {
  revalidatePath("/conexoes");
  redirect(erro ? `/conexoes?erro=${erro}` : "/conexoes");
}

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

// só o token (a BM sai do próprio token) e um apelido opcional; o mesmo usuário do sistema atualiza o token
export async function adicionarUsuarioSistema(input: { token: string; nome?: string }): Promise<Resultado> {
  const me = await requireDono();
  const p = z.object({ token: z.string().trim().min(10), nome: z.string().trim().max(80).optional() }).safeParse(input);
  if (!p.success) return falha("Cole o token do usuário do sistema.");
  let id: string;
  try {
    id = (await addSystemUser(p.data.token, { nome: p.data.nome }, { createdBy: me.userId })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", erro: mensagemMeta(e) } });
    return falha(mensagemMeta(e, "Não deu para conectar com este token."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "system_user" } });
  return concluir(id);
}

// "App do Facebook": App ID + App Secret + token (Graph API Explorer); o segredo nunca volta ao navegador
export async function adicionarApp(input: { appId: string; appSecret: string; token: string; nome?: string }): Promise<Resultado> {
  const me = await requireDono();
  const p = z.object({ appId: z.string().trim().regex(/^\d{5,25}$/), appSecret: z.string().trim().min(10).max(200), token: z.string().trim().min(10), nome: z.string().trim().max(80).optional() }).safeParse(input);
  if (!p.success) return falha("Confira o App ID (só números), o App Secret e o token de acesso.");
  let id: string;
  try {
    id = (await addAppConnection(p.data, { createdBy: me.userId })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "app", erro: mensagemMeta(e) } });
    return falha(mensagemMeta(e, "O Facebook recusou as credenciais."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "app" } });
  return concluir(id);
}

// Editar perfil › Apps › Atualizar token: troca o token da mesma conexão (validado antes de salvar)
export async function atualizarToken(input: { id: string; token: string }): Promise<Resultado> {
  await requireDono();
  const p = z.object({ id: z.uuid(), token: z.string().trim().min(10) }).safeParse(input);
  if (!p.success) return falha("Cole o novo token de acesso.");
  try {
    await refreshToken(p.data.id, p.data.token);
  } catch (e) {
    await logActivity({ action: "conexao.atualizar_token", targetType: "connection", targetId: p.data.id, result: "erro", detail: { erro: mensagemMeta(e) } });
    return falha(mensagemMeta(e, "Não deu para atualizar o token."));
  }
  await logActivity({ action: "conexao.atualizar_token", targetType: "connection", targetId: p.data.id, result: "ok" });
  return concluir(p.data.id);
}

// Editar perfil › Apps › Validar credenciais: só confere se o Facebook ainda aceita o token
export async function validarCredenciais(input: { id: string }): Promise<Resultado> {
  await requireDono();
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return falha("Dados inválidos.");
  const a = await connectionAuth(id.data);
  if (!a) return falha("Perfil não encontrado.");
  try {
    await graph(a.token, "me", { params: { fields: "id" }, appSecret: a.appSecret });
    return { ok: true };
  } catch (e) {
    return falha(mensagemMeta(e, "O Facebook recusou as credenciais."));
  }
}

async function concluir(id: string): Promise<Resultado> {
  const erro = await syncAndLog(id);
  revalidatePath("/conexoes");
  return erro ? falha(`Perfil salvo, mas a sincronização falhou: ${erro}`) : { ok: true };
}

export async function renomearConexao(input: { id: string; name: string }): Promise<Resultado> {
  await requireDono();
  const p = z.object({ id: z.uuid(), name: z.string().trim().max(80) }).safeParse(input);
  if (!p.success) return falha("Informe um nome de até 80 caracteres.");
  let name = p.data.name;
  if (!name) {
    // em branco volta ao nome da conta do Facebook, como na referência
    const { data } = await admin().from("connections").select("fb_name").eq("id", p.data.id).maybeSingle();
    name = ((data as { fb_name?: string | null } | null)?.fb_name ?? "").trim();
    if (!name) return falha("Informe um nome para o perfil.");
  }
  const { error } = await admin().from("connections").update({ name }).eq("id", p.data.id);
  await logActivity({ action: "conexao.renomear", targetType: "connection", targetId: p.data.id, result: error ? "erro" : "ok" });
  if (error) return falha("Não foi possível renomear.");
  revalidatePath("/conexoes");
  return { ok: true };
}

export async function sincronizar(fd: FormData) {
  await requireDono();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) fim("dados");
  fim((await syncAndLog(id.data)) ? "sync" : undefined);
}

export async function removerConexao(fd: FormData) {
  await requireDono();
  const id = z.uuid().safeParse(fd.get("id"));
  if (!id.success) fim("dados");
  // só a conexão: contas ficam (connection_id vira null) e o histórico é preservado
  const { error } = await admin().from("connections").delete().eq("id", id.data);
  await logActivity({ action: "conexao.remover", targetType: "connection", targetId: id.data, result: error ? "erro" : "ok" });
  fim(error ? "remover" : undefined);
}
