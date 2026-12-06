"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { decrypt, encrypt } from "@/lib/crypto";
import { testProxyTarget, type ProxyTestResult } from "@/lib/proxy/dispatcher";
import { validateProxyInput } from "@/lib/proxy/parse";
import { getProxySettings, prepareConnectionProxyPatch, type ProxyDbLike } from "@/lib/proxy/resolve";
import type { ProxyProtocol, ProxySelectionInput } from "@/lib/proxy/types";
import { admin } from "@/lib/supabase/admin";

export type ProxyActionResult = { ok: true } | { ok: false; error: string };
const ok = (): ProxyActionResult => ({ ok: true });
const falha = (error: string): ProxyActionResult => ({ ok: false, error });

async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

export async function salvarConfigProxy(input: { blockIpLeak: boolean; requireRemoteDns: boolean }): Promise<ProxyActionResult> {
  const me = await requireDono();
  const parsed = z.object({ blockIpLeak: z.boolean(), requireRemoteDns: z.boolean() }).safeParse(input);
  if (!parsed.success) return falha("Configuração inválida.");
  const sb = admin();
  const { error } = await sb.from("proxy_settings").upsert({
    id: 1,
    block_ip_leak: parsed.data.blockIpLeak,
    require_remote_dns: parsed.data.requireRemoteDns,
    updated_at: new Date().toISOString(),
    updated_by: me.userId,
  });
  await logActivity({
    action: "proxy.configurar_seguranca",
    targetType: "proxy_settings",
    result: error ? "erro" : "ok",
    detail: parsed.data,
  });
  if (error) return falha("Não foi possível salvar a proteção contra vazamento de IP.");
  revalidatePath("/conexoes");
  return ok();
}

export async function criarProxy(input: {
  name: string;
  protocol: string;
  host: string;
  port: number | string;
  username?: string | null;
  password?: string | null;
  country?: string | null;
  active?: boolean;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const me = await requireDono();
  const name = input.name.trim();
  if (!name || name.length > 80) return { ok: false, error: "Informe um nome de até 80 caracteres." };
  const val = validateProxyInput(input);
  if (!val.ok) return val;

  const usernameEnc = val.data.username ? encrypt(val.data.username) : null;
  const passwordEnc = val.data.password ? encrypt(val.data.password) : null;
  const { data, error } = await admin()
    .from("proxies")
    .insert({
      name,
      protocol: val.data.protocol,
      host: val.data.host,
      port: val.data.port,
      username_enc: usernameEnc,
      password_enc: passwordEnc,
      has_auth: Boolean(usernameEnc || passwordEnc),
      country: val.data.country,
      active: input.active ?? true,
      created_by: me.userId,
    })
    .select("id")
    .single();
  await logActivity({
    action: "proxy.adicionar",
    targetType: "proxy",
    targetId: data?.id as string | undefined,
    result: error ? "erro" : "ok",
    detail: { protocol: val.data.protocol, country: val.data.country },
  });
  if (error || !data) return { ok: false, error: "Não foi possível cadastrar o proxy." };
  revalidatePath("/conexoes");
  return { ok: true, id: data.id as string };
}

export async function editarProxy(input: {
  id: string;
  name: string;
  protocol: string;
  host: string;
  port: number | string;
  username?: string | null;
  password?: string | null;
  keepPassword?: boolean;
  clearAuth?: boolean;
  country?: string | null;
  active?: boolean;
}): Promise<ProxyActionResult> {
  await requireDono();
  if (!z.uuid().safeParse(input.id).success) return falha("Proxy inválido.");
  const name = input.name.trim();
  if (!name || name.length > 80) return falha("Informe um nome de até 80 caracteres.");
  const val = validateProxyInput(input);
  if (!val.ok) return val;

  const sb = admin();
  const { data: atual } = await sb
    .from("proxies")
    .select("username_enc,password_enc")
    .eq("id", input.id)
    .maybeSingle();
  if (!atual) return falha("Proxy não encontrado.");

  const usernameEnc = input.clearAuth ? null : val.data.username ? encrypt(val.data.username) : null;
  const passwordEnc = input.clearAuth
    ? null
    : val.data.password
      ? encrypt(val.data.password)
      : input.keepPassword && val.data.protocol !== "socks4"
        ? (atual.password_enc as string | null)
        : null;

  const { error } = await sb
    .from("proxies")
    .update({
      name,
      protocol: val.data.protocol,
      host: val.data.host,
      port: val.data.port,
      username_enc: usernameEnc,
      password_enc: passwordEnc,
      has_auth: Boolean(usernameEnc || passwordEnc),
      country: val.data.country,
      ...(input.active !== undefined ? { active: input.active } : {}),
    })
    .eq("id", input.id);
  await logActivity({
    action: "proxy.editar",
    targetType: "proxy",
    targetId: input.id,
    result: error ? "erro" : "ok",
    detail: { protocol: val.data.protocol, country: val.data.country },
  });
  if (error) return falha("Não foi possível atualizar o proxy.");
  revalidatePath("/conexoes");
  return ok();
}

export async function alternarProxy(input: { id: string; active: boolean }): Promise<ProxyActionResult> {
  await requireDono();
  if (!z.uuid().safeParse(input.id).success) return falha("Proxy inválido.");
  const { error } = await admin().from("proxies").update({ active: input.active }).eq("id", input.id);
  await logActivity({ action: "proxy.alternar", targetType: "proxy", targetId: input.id, result: error ? "erro" : "ok", detail: { active: input.active } });
  if (error) return falha("Não foi possível alterar o status do proxy.");
  revalidatePath("/conexoes");
  return ok();
}

export async function excluirProxy(input: { id: string }): Promise<ProxyActionResult> {
  await requireDono();
  if (!z.uuid().safeParse(input.id).success) return falha("Proxy inválido.");
  const { error } = await admin().from("proxies").delete().eq("id", input.id);
  await logActivity({ action: "proxy.excluir", targetType: "proxy", targetId: input.id, result: error ? "erro" : "ok" });
  if (error) return falha("Não foi possível excluir o proxy.");
  revalidatePath("/conexoes");
  return ok();
}

export async function testarProxySalvo(input: { id: string }): Promise<ProxyTestResult> {
  await requireDono();
  if (!z.uuid().safeParse(input.id).success) return { ok: false, error: "Proxy inválido." };
  const sb = admin();
  const { data: row } = await sb
    .from("proxies")
    .select("id,protocol,host,port,username_enc,password_enc,country")
    .eq("id", input.id)
    .maybeSingle();
  if (!row) return { ok: false, error: "Proxy não encontrado." };
  let username: string | null = null;
  let password: string | null = null;
  try {
    username = row.username_enc ? decrypt(row.username_enc as string) : null;
    password = row.password_enc ? decrypt(row.password_enc as string) : null;
  } catch {
    return { ok: false, error: "Não foi possível ler as credenciais deste proxy." };
  }
  const settings = await getProxySettings(sb as unknown as ProxyDbLike);
  const res = await testProxyTarget(
    {
      id: row.id as string,
      protocol: row.protocol as ProxyProtocol,
      host: row.host as string,
      port: row.port as number,
      username,
      password,
      country: (row.country as string | null) ?? null,
    },
    { requireRemoteDns: settings.blockIpLeak && settings.requireRemoteDns },
  );
  await sb
    .from("proxies")
    .update({
      last_checked_at: new Date().toISOString(),
      last_ip: res.ok ? res.ip : null,
      last_country: res.ok ? res.country : null,
      last_latency_ms: res.ok ? res.latencyMs : null,
      last_error: res.ok ? null : res.error,
    })
    .eq("id", input.id);
  revalidatePath("/conexoes");
  return res;
}

export async function testarProxyAvulso(input: {
  protocol: string;
  host: string;
  port: number | string;
  username?: string | null;
  password?: string | null;
  connectionId?: string | null;
  keepPassword?: boolean;
}): Promise<ProxyTestResult> {
  await requireDono();
  const val = validateProxyInput(input);
  if (!val.ok) return val;
  const sb = admin();
  let password = val.data.password;
  if (!password && input.keepPassword && input.connectionId && z.uuid().safeParse(input.connectionId).success) {
    const { data } = await sb
      .from("connections")
      .select("custom_proxy_password_enc")
      .eq("id", input.connectionId)
      .maybeSingle();
    if (data?.custom_proxy_password_enc) {
      try {
        password = decrypt(data.custom_proxy_password_enc as string);
      } catch {
        password = null;
      }
    }
  }
  const settings = await getProxySettings(sb as unknown as ProxyDbLike);
  return testProxyTarget(
    {
      protocol: val.data.protocol,
      host: val.data.host,
      port: val.data.port,
      username: val.data.username,
      password,
      country: val.data.country,
    },
    { requireRemoteDns: settings.blockIpLeak && settings.requireRemoteDns },
  );
}

export async function salvarProxyConexao(input: { connectionId: string; proxy: ProxySelectionInput }): Promise<ProxyActionResult> {
  await requireDono();
  if (!z.uuid().safeParse(input.connectionId).success) return falha("Perfil inválido.");
  const sb = admin();
  const { data: atual } = await sb
    .from("connections")
    .select("id,custom_proxy_username_enc,custom_proxy_password_enc")
    .eq("id", input.connectionId)
    .maybeSingle();
  if (!atual) return falha("Perfil não encontrado.");

  const prep = await prepareConnectionProxyPatch(sb as unknown as ProxyDbLike, input.proxy, {
    custom_proxy_username_enc: atual.custom_proxy_username_enc as string | null,
    custom_proxy_password_enc: atual.custom_proxy_password_enc as string | null,
  });
  if (!prep.ok) return falha(prep.error);

  const { error } = await sb.from("connections").update(prep.patch).eq("id", input.connectionId);
  await logActivity({
    action: "conexao.proxy",
    targetType: "connection",
    targetId: input.connectionId,
    result: error ? "erro" : "ok",
    detail: { mode: prep.patch.proxy_mode, blockIpLeak: prep.patch.block_ip_leak },
  });
  if (error) return falha("Não foi possível salvar o proxy deste perfil.");
  revalidatePath("/conexoes");
  return ok();
}
