"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { env } from "@/lib/env";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { preferencesSchema, type Preferences } from "./preferences-schema";

const roleSchema = z.enum(["dono", "gestor", "visualizador"]);

// every action re-checks on the server that the caller is the owner
async function requireOwner() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

function finish(error?: string): never {
  revalidatePath("/configuracoes");
  redirect(error ? `/configuracoes?aba=equipe&erro=${encodeURIComponent(error)}` : "/configuracoes?aba=equipe");
}

export async function invite(fd: FormData) {
  await requireOwner();
  const p = z.object({ email: z.email(), nome: z.string().trim().min(1), papel: roleSchema }).safeParse(Object.fromEntries(fd));
  if (!p.success) finish("Informe nome, e-mail válido e papel.");
  const { email, nome: name, papel: role } = p.data;
  const sb = admin();
  const { data, error } = await sb.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${env.APP_URL}/auth/confirm`,
    data: { name },
  });
  if (error || !data.user) {
    await logActivity({ action: "equipe.convidar", targetType: "member", result: "erro", detail: { email, erro: error?.message } });
    finish("Não foi possível enviar o convite.");
  }
  const { error: e2 } = await sb.from("members").insert({ user_id: data.user.id, name, role });
  if (e2) {
    // data.user was created by this call (inviting an already registered email fails earlier)
    await sb.auth.admin.deleteUser(data.user.id);
    await logActivity({ action: "equipe.convidar", targetType: "member", result: "erro", detail: { email, erro: e2.message } });
    finish("Não foi possível registrar o membro (e-mail já cadastrado?).");
  }
  await logActivity({ action: "equipe.convidar", targetType: "member", targetId: data.user.id, result: "ok", detail: { email, papel: role } });
  finish();
}

export async function changeRole(fd: FormData) {
  const me = await requireOwner();
  const p = z.object({ userId: z.uuid(), papel: roleSchema }).safeParse(Object.fromEntries(fd));
  if (!p.success) finish("Dados inválidos.");
  if (p.data.userId === me.userId) finish("Você não pode mudar o seu próprio papel.");
  const { error } = await admin().from("members").update({ role: p.data.papel }).eq("user_id", p.data.userId);
  await logActivity({ action: "equipe.mudar_papel", targetType: "member", targetId: p.data.userId, result: error ? "erro" : "ok", detail: { papel: p.data.papel } });
  finish(error ? "Não foi possível mudar o papel." : undefined);
}

export async function removeMember(fd: FormData) {
  const me = await requireOwner();
  const p = z.object({ userId: z.uuid() }).safeParse(Object.fromEntries(fd));
  if (!p.success) finish("Dados inválidos.");
  if (p.data.userId === me.userId) finish("Você não pode remover a si mesmo.");
  const sb = admin();
  const { error } = await sb.from("members").delete().eq("user_id", p.data.userId);
  // also deletes the auth user, otherwise the same email could never be invited again
  const { error: e2 } = error ? { error: null } : await sb.auth.admin.deleteUser(p.data.userId);
  const failure = error ?? e2;
  await logActivity({ action: "equipe.remover", targetType: "member", targetId: p.data.userId, result: failure ? "erro" : "ok", detail: failure ? { erro: failure.message } : undefined });
  finish(failure ? "Não foi possível remover." : undefined);
}

export async function grantAccounts(fd: FormData) {
  await requireOwner();
  const userId = z.uuid().safeParse(fd.get("userId"));
  const accounts = z.array(z.uuid()).safeParse(fd.getAll("contas"));
  if (!userId.success || !accounts.success) finish("Dados inválidos.");
  const sb = admin();
  // replaces the whole set: delete and re-insert
  const { error: e1 } = await sb.from("member_accounts").delete().eq("user_id", userId.data);
  const { error: e2 } = accounts.data.length
    ? await sb.from("member_accounts").insert(accounts.data.map((id) => ({ user_id: userId.data, ad_account_id: id })))
    : { error: null };
  const error = e1 ?? e2;
  await logActivity({ action: "equipe.liberar_contas", targetType: "member", targetId: userId.data, result: error ? "erro" : "ok", detail: { contas: accounts.data } });
  finish(error ? "Não foi possível salvar as contas liberadas." : undefined);
}

// any member changes their own name; the members RLS only lets the owner write, so it uses admin bound to the caller's own user_id
export async function saveName(name: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  const p = z.string().trim().min(1).max(80).safeParse(name);
  if (!p.success) return { ok: false, error: "Informe um nome de 1 a 80 caracteres." };
  const { error } = await admin().from("members").update({ name: p.data }).eq("user_id", me.userId);
  await logActivity({ action: "conta.nome", targetType: "member", targetId: me.userId, result: error ? "erro" : "ok" });
  if (error) return { ok: false, error: "Não foi possível salvar o nome." };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Currency, Time zone and Default catalog image: personal preferences, written with the member's own session (RLS member_settings_own)
export async function savePreferences(input: Preferences): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  const p = preferencesSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const { currency, timezone, catalogImageId } = p.data;
  const sb = await createClient();
  if (catalogImageId) {
    // the database only guarantees the media exists; a video does not work as a catalog image
    const { data } = await sb.from("media").select("kind").eq("id", catalogImageId).maybeSingle();
    if (data?.kind !== "image") return { ok: false, error: "Escolha uma imagem da Biblioteca de Mídia." };
  }
  const { error } = await sb.from("member_settings").upsert({
    user_id: me.userId,
    updated_at: new Date().toISOString(),
    // only the columns sent: the upsert does not touch the others
    ...(currency !== undefined && { currency }),
    ...(timezone !== undefined && { timezone }),
    ...(catalogImageId !== undefined && { catalog_image_id: catalogImageId }),
  }, { onConflict: "user_id" });
  await logActivity({ action: "conta.preferencias", targetType: "member", targetId: me.userId, result: error ? "erro" : "ok", detail: error ? { ...p.data, erro: error.message } : p.data });
  if (error) return { ok: false, error: "Não foi possível salvar." };
  revalidatePath("/configuracoes");
  return { ok: true };
}
