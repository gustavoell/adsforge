"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { protectionInputSchema } from "@/lib/protection";
import { createClient } from "@/lib/supabase/server";

type Res<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);
const MIGRATION_NOTICE = "Aplique a migração 0024 (supabase/migrations/0024_protecao.sql) para usar a proteção Anti-Spy / Anti-Clone.";
const NO_PERMISSION = "Seu papel é somente leitura; peça acesso de gestor ou dono para alterar proteções.";
const PAGE_PATH = "/configuracoes/protecao";

async function requireWriter() {
  const me = await requireMember();
  return me.role === "visualizador" ? null : me;
}

export async function createProtection(input: unknown): Promise<Res<{ id: string }>> {
  const me = await requireWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  const parsed = protectionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const token = randomBytes(16).toString("hex");
  const d = parsed.data;
  const sb = await createClient();
  const { data, error } = await sb
    .from("landing_protections")
    .insert({
      name: d.name,
      token,
      allowed_domains: d.allowedDomains,
      redirect_url: d.redirectUrl,
      anti_clone: d.antiClone,
      anti_spy: d.antiSpy,
      block_copy: d.blockCopy,
      block_iframe: d.blockIframe,
      active: d.active,
      created_by: me.userId,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { ok: false, error: error && MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível criar o perfil de proteção." };
  }
  await logActivity({ action: "protecao.criar", targetType: "landing_protection", targetId: data.id, result: "ok", detail: { nome: d.name, dominios: d.allowedDomains.length } });
  revalidatePath(PAGE_PATH);
  revalidatePath("/criar-campanha");
  return { ok: true, id: data.id };
}

export async function updateProtection(id: unknown, input: unknown): Promise<Res> {
  const me = await requireWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Perfil inválido." };
  const parsed = protectionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const d = parsed.data;
  const sb = await createClient();
  const { data, error } = await sb
    .from("landing_protections")
    .update({
      name: d.name,
      allowed_domains: d.allowedDomains,
      redirect_url: d.redirectUrl,
      anti_clone: d.antiClone,
      anti_spy: d.antiSpy,
      block_copy: d.blockCopy,
      block_iframe: d.blockIframe,
      active: d.active,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id as string)
    .select("id");

  if (error || !data?.length) {
    return { ok: false, error: error && MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível atualizar o perfil de proteção." };
  }
  await logActivity({ action: "protecao.atualizar", targetType: "landing_protection", targetId: id as string, result: "ok", detail: { nome: d.name } });
  revalidatePath(PAGE_PATH);
  revalidatePath("/criar-campanha");
  return { ok: true };
}

export async function toggleProtection(id: unknown, active: boolean): Promise<Res> {
  const me = await requireWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  if (!z.uuid().safeParse(id).success || typeof active !== "boolean") return { ok: false, error: "Parâmetros inválidos." };

  const sb = await createClient();
  const { data, error } = await sb
    .from("landing_protections")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id as string)
    .select("id,name");

  if (error || !data?.length) {
    return { ok: false, error: error && MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível atualizar o status do perfil." };
  }
  await logActivity({ action: "protecao.alternar", targetType: "landing_protection", targetId: id as string, result: "ok", detail: { nome: data[0].name, ativo: active } });
  revalidatePath(PAGE_PATH);
  revalidatePath("/criar-campanha");
  return { ok: true };
}

export async function deleteProtection(id: unknown): Promise<Res> {
  const me = await requireWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Perfil inválido." };

  const sb = await createClient();
  const { data, error } = await sb.from("landing_protections").delete().eq("id", id as string).select("id,name");
  if (error || !data?.length) {
    return { ok: false, error: error && MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível excluir o perfil." };
  }
  await logActivity({ action: "protecao.excluir", targetType: "landing_protection", targetId: id as string, result: "ok", detail: { nome: data[0].name } });
  revalidatePath(PAGE_PATH);
  revalidatePath("/criar-campanha");
  return { ok: true };
}

export async function clearAlerts(protectionId: unknown): Promise<Res> {
  const me = await requireWriter();
  if (!me) return { ok: false, error: NO_PERMISSION };
  if (!z.uuid().safeParse(protectionId).success) return { ok: false, error: "Perfil inválido." };

  const sb = await createClient();
  const { error } = await sb.from("landing_clone_events").delete().eq("protection_id", protectionId as string);
  if (error) {
    return { ok: false, error: MISSING_TABLE_CODES.has(error.code) ? MIGRATION_NOTICE : "Não foi possível limpar os alertas." };
  }
  await logActivity({ action: "protecao.limpar_alertas", targetType: "landing_protection", targetId: protectionId as string, result: "ok" });
  revalidatePath(PAGE_PATH);
  return { ok: true };
}
