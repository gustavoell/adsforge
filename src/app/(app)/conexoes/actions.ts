"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { encrypt } from "@/lib/crypto";
import { connectionAuth } from "@/lib/meta/catalogs";
import { graph } from "@/lib/meta/client";
import { mensagemMeta } from "@/lib/meta/erros";
import { addAppConnection, addSystemUser, buildLoginUrl, PROXY_COOKIE, refreshToken, STATE_COOKIE } from "@/lib/meta/oauth";
import { syncAndLog } from "@/lib/meta/run-sync";
import { criarSystemUser, listarBMs, resumoAtivos, type AppCred } from "@/lib/meta/system-user";
import { prepareConnectionProxyPatch, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxySelectionInput } from "@/lib/proxy/types";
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

async function setOAuthCookies(proxyPayload: string) {
  const state = randomBytes(32).toString("hex");
  const jar = await cookies();
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, maxAge: 600, path: "/api/meta/oauth" };
  jar.set(STATE_COOKIE, state, opts);
  jar.set(PROXY_COOKIE, encrypt(proxyPayload), opts);
  return state;
}

// também serve para reconectar um perfil (o callback reaproveita a conexão do mesmo usuário)
export async function conectarPerfil(fd?: FormData) {
  await requireDono();
  const rawId = fd?.get("connectionId");
  const cid = typeof rawId === "string" && z.uuid().safeParse(rawId).success ? rawId : null;
  const state = await setOAuthCookies(JSON.stringify(cid ? { existingConnectionId: cid } : { mode: "none", blockIpLeak: true }));
  redirect(buildLoginUrl(state));
}

export async function iniciarConexaoPerfil(proxyInput?: ProxySelectionInput): Promise<Resultado> {
  await requireDono();
  const sel: ProxySelectionInput = proxyInput ?? { mode: "none", blockIpLeak: true };
  const prep = await prepareConnectionProxyPatch(admin() as unknown as ProxyDbLike, sel);
  if (!prep.ok) return falha(prep.error);
  const state = await setOAuthCookies(JSON.stringify(sel));
  redirect(buildLoginUrl(state));
}

export type Resultado = { ok: true } | { ok: false; error: string };
const falha = (error: string): Resultado => ({ ok: false, error });

// só o token (a BM sai do próprio token) e um apelido opcional; o mesmo usuário do sistema atualiza o token
export async function adicionarUsuarioSistema(input: { token: string; nome?: string; proxy?: ProxySelectionInput }): Promise<Resultado> {
  const me = await requireDono();
  const p = z.object({ token: z.string().trim().min(10), nome: z.string().trim().max(80).optional() }).safeParse(input);
  if (!p.success) return falha("Cole o token do usuário do sistema.");
  const prep = await prepareConnectionProxyPatch(admin() as unknown as ProxyDbLike, input.proxy ?? { mode: "none", blockIpLeak: true });
  if (!prep.ok) return falha(prep.error);
  let id: string;
  try {
    id = (await addSystemUser(p.data.token, { nome: p.data.nome, proxyPatch: prep.patch }, { createdBy: me.userId, proxy: prep.config })).id;
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", erro: mensagemMeta(e) } });
    return falha(mensagemMeta(e, "Não deu para conectar com este token."));
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: id, result: "ok", detail: { tipo: "system_user" } });
  return concluir(id);
}

// "App do Facebook": App ID + App Secret + token (Graph API Explorer); o segredo nunca volta ao navegador
export async function adicionarApp(input: { appId: string; appSecret: string; token: string; nome?: string; proxy?: ProxySelectionInput }): Promise<Resultado> {
  const me = await requireDono();
  const p = z.object({ appId: z.string().trim().regex(/^\d{5,25}$/), appSecret: z.string().trim().min(10).max(200), token: z.string().trim().min(10), nome: z.string().trim().max(80).optional() }).safeParse(input);
  if (!p.success) return falha("Confira o App ID (só números), o App Secret e o token de acesso.");
  const prep = await prepareConnectionProxyPatch(admin() as unknown as ProxyDbLike, input.proxy ?? { mode: "none", blockIpLeak: true });
  if (!prep.ok) return falha(prep.error);
  let id: string;
  try {
    id = (await addAppConnection({ ...p.data, proxyPatch: prep.patch }, { createdBy: me.userId, proxy: prep.config })).id;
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
    await graph(a.token, "me", { params: { fields: "id" }, appSecret: a.appSecret, proxy: a.proxy });
    return { ok: true };
  } catch (e) {
    return falha(mensagemMeta(e, "O Facebook recusou as credenciais."));
  }
}

// credencial de uma conexão "app" (só no servidor); null = não é app ou o segredo não abre
async function credApp(id: string): Promise<AppCred | null> {
  const a = await connectionAuth(id);
  if (!a || a.kind !== "app" || !a.appSecret) return null;
  const { data: c } = await admin().from("connections").select("app_id,proxy_mode,proxy_id,custom_proxy_protocol,custom_proxy_host,custom_proxy_port,custom_proxy_username_enc,custom_proxy_password_enc,custom_proxy_has_auth,custom_proxy_country,block_ip_leak").eq("id", id).maybeSingle();
  if (!c?.app_id) return null;
  return {
    appId: c.app_id,
    appSecret: a.appSecret,
    token: a.token,
    proxy: a.proxy,
    proxyPatch: {
      proxy_mode: (c.proxy_mode ?? "none") as ProxySelectionInput["mode"],
      proxy_id: c.proxy_id ?? null,
      custom_proxy_protocol: c.custom_proxy_protocol ?? null,
      custom_proxy_host: c.custom_proxy_host ?? null,
      custom_proxy_port: c.custom_proxy_port ?? null,
      custom_proxy_username_enc: c.custom_proxy_username_enc ?? null,
      custom_proxy_password_enc: c.custom_proxy_password_enc ?? null,
      custom_proxy_has_auth: Boolean(c.custom_proxy_has_auth),
      custom_proxy_country: c.custom_proxy_country ?? null,
      block_ip_leak: c.block_ip_leak ?? true,
    },
  };
}
const semApp = "Esta criação só funciona num perfil com credencial de App (App ID e App Secret).";

// Editar perfil › Apps › Criação assistida de System User: BMs em que o dono do token está
export async function listarBMsDoApp(input: { id: string }): Promise<{ ok: true; bms: { id: string; name: string }[] } | { ok: false; error: string }> {
  await requireDono();
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return { ok: false, error: "Dados inválidos." };
  const cred = await credApp(id.data);
  if (!cred) return { ok: false, error: semApp };
  try {
    return { ok: true, bms: await listarBMs(cred) };
  } catch (e) {
    return { ok: false, error: mensagemMeta(e) };
  }
}

// cria o usuário do sistema na BM com o app deste perfil e cadastra como um perfil novo (system_user)
export async function criarUsuarioSistema(input: { id: string; bmId: string; nome: string }): Promise<{ ok: true; aviso: string } | { ok: false; error: string }> {
  const me = await requireDono();
  const p = z.object({ id: z.uuid(), bmId: z.string().trim().regex(/^\d{5,25}$/), nome: z.string().trim().min(1).max(80) }).safeParse(input);
  if (!p.success) return { ok: false, error: "Escolha a BM e dê um nome ao usuário do sistema." };
  const cred = await credApp(p.data.id);
  if (!cred) return { ok: false, error: semApp };
  let r: Awaited<ReturnType<typeof criarSystemUser>>;
  try {
    r = await criarSystemUser(cred, { bmId: p.data.bmId, nome: p.data.nome }, { createdBy: me.userId });
  } catch (e) {
    await logActivity({ action: "conexao.adicionar", targetType: "connection", result: "erro", detail: { tipo: "system_user", assistida: true, origem: p.data.id, bm: p.data.bmId, erro: mensagemMeta(e) } });
    return { ok: false, error: mensagemMeta(e, "Não deu para criar o usuário do sistema.") };
  }
  await logActivity({ action: "conexao.adicionar", targetType: "connection", targetId: r.connection.id, result: "ok", detail: { tipo: "system_user", assistida: true, origem: p.data.id, bm: p.data.bmId, contas: r.contas, paginas: r.paginas } });
  const sync = await concluir(r.connection.id);
  const aviso = resumoAtivos(r.contas, r.paginas);
  return sync.ok ? { ok: true, aviso } : { ok: false, error: `${aviso} ${sync.error}` };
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
