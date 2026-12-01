"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { env } from "@/lib/env";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { preferenciasSchema, type Preferencias } from "./preferencias-schema";

const role = z.enum(["dono", "gestor", "visualizador"]);

// toda ação reconfere no servidor que quem chama é dono
async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

function fim(erro?: string): never {
  revalidatePath("/configuracoes");
  redirect(erro ? `/configuracoes?aba=equipe&erro=${encodeURIComponent(erro)}` : "/configuracoes?aba=equipe");
}

export async function convidar(fd: FormData) {
  await requireDono();
  const p = z.object({ email: z.email(), nome: z.string().trim().min(1), papel: role }).safeParse(Object.fromEntries(fd));
  if (!p.success) fim("Informe nome, e-mail válido e papel.");
  const { email, nome, papel } = p.data;
  const sb = admin();
  const { data, error } = await sb.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${env.APP_URL}/auth/confirm`,
    data: { name: nome },
  });
  if (error || !data.user) {
    await logActivity({ action: "equipe.convidar", targetType: "member", result: "erro", detail: { email, erro: error?.message } });
    fim("Não foi possível enviar o convite.");
  }
  const { error: e2 } = await sb.from("members").insert({ user_id: data.user.id, name: nome, role: papel });
  if (e2) {
    // data.user foi criado por esta chamada (convite de e-mail já cadastrado falha antes)
    await sb.auth.admin.deleteUser(data.user.id);
    await logActivity({ action: "equipe.convidar", targetType: "member", result: "erro", detail: { email, erro: e2.message } });
    fim("Não foi possível registrar o membro (e-mail já cadastrado?).");
  }
  await logActivity({ action: "equipe.convidar", targetType: "member", targetId: data.user.id, result: "ok", detail: { email, papel } });
  fim();
}

export async function mudarPapel(fd: FormData) {
  const me = await requireDono();
  const p = z.object({ userId: z.uuid(), papel: role }).safeParse(Object.fromEntries(fd));
  if (!p.success) fim("Dados inválidos.");
  if (p.data.userId === me.userId) fim("Você não pode mudar o seu próprio papel.");
  const { error } = await admin().from("members").update({ role: p.data.papel }).eq("user_id", p.data.userId);
  await logActivity({ action: "equipe.mudar_papel", targetType: "member", targetId: p.data.userId, result: error ? "erro" : "ok", detail: { papel: p.data.papel } });
  fim(error ? "Não foi possível mudar o papel." : undefined);
}

export async function remover(fd: FormData) {
  const me = await requireDono();
  const p = z.object({ userId: z.uuid() }).safeParse(Object.fromEntries(fd));
  if (!p.success) fim("Dados inválidos.");
  if (p.data.userId === me.userId) fim("Você não pode remover a si mesmo.");
  const sb = admin();
  const { error } = await sb.from("members").delete().eq("user_id", p.data.userId);
  // apaga também o usuário de auth, senão o mesmo e-mail nunca poderia ser convidado de novo
  const { error: e2 } = error ? { error: null } : await sb.auth.admin.deleteUser(p.data.userId);
  const falha = error ?? e2;
  await logActivity({ action: "equipe.remover", targetType: "member", targetId: p.data.userId, result: falha ? "erro" : "ok", detail: falha ? { erro: falha.message } : undefined });
  fim(falha ? "Não foi possível remover." : undefined);
}

export async function liberarContas(fd: FormData) {
  await requireDono();
  const userId = z.uuid().safeParse(fd.get("userId"));
  const contas = z.array(z.uuid()).safeParse(fd.getAll("contas"));
  if (!userId.success || !contas.success) fim("Dados inválidos.");
  const sb = admin();
  // troca o conjunto inteiro: apaga e reinsere
  const { error: e1 } = await sb.from("member_accounts").delete().eq("user_id", userId.data);
  const { error: e2 } = contas.data.length
    ? await sb.from("member_accounts").insert(contas.data.map((id) => ({ user_id: userId.data, ad_account_id: id })))
    : { error: null };
  const erro = e1 ?? e2;
  await logActivity({ action: "equipe.liberar_contas", targetType: "member", targetId: userId.data, result: erro ? "erro" : "ok", detail: { contas: contas.data } });
  fim(erro ? "Não foi possível salvar as contas liberadas." : undefined);
}

// qualquer membro troca o próprio nome; o RLS de members só deixa o dono escrever, então usa o admin preso ao próprio user_id
export async function salvarNome(nome: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  const p = z.string().trim().min(1).max(80).safeParse(nome);
  if (!p.success) return { ok: false, error: "Informe um nome de 1 a 80 caracteres." };
  const { error } = await admin().from("members").update({ name: p.data }).eq("user_id", me.userId);
  await logActivity({ action: "conta.nome", targetType: "member", targetId: me.userId, result: error ? "erro" : "ok" });
  if (error) return { ok: false, error: "Não foi possível salvar o nome." };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Moeda, Fuso e Imagem Padrão do Catálogo: preferências pessoais, gravadas pela sessão do próprio membro (RLS member_settings_own)
export async function salvarPreferencias(input: Preferencias): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireMember();
  const p = preferenciasSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "Dados inválidos." };
  const { currency, timezone, catalogImageId } = p.data;
  const sb = await createClient();
  if (catalogImageId) {
    // o banco só garante que a mídia existe; vídeo não serve de imagem de catálogo
    const { data } = await sb.from("media").select("kind").eq("id", catalogImageId).maybeSingle();
    if (data?.kind !== "image") return { ok: false, error: "Escolha uma imagem da Biblioteca de Mídia." };
  }
  const { error } = await sb.from("member_settings").upsert({
    user_id: me.userId,
    updated_at: new Date().toISOString(),
    // só as colunas enviadas: o upsert não mexe nas outras
    ...(currency !== undefined && { currency }),
    ...(timezone !== undefined && { timezone }),
    ...(catalogImageId !== undefined && { catalog_image_id: catalogImageId }),
  }, { onConflict: "user_id" });
  await logActivity({ action: "conta.preferencias", targetType: "member", targetId: me.userId, result: error ? "erro" : "ok", detail: error ? { ...p.data, erro: error.message } : p.data });
  if (error) return { ok: false, error: "Não foi possível salvar." };
  revalidatePath("/configuracoes");
  return { ok: true };
}
