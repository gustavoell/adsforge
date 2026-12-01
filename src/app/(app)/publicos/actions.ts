"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { mesclar, publicoSchema } from "@/lib/publicos";
import { admin } from "@/lib/supabase/admin";

type R = { ok: true } | { ok: false; error: string };

// mesma regra dos presets: dono e gestor escrevem; visualizador é só leitura
export async function salvarPublico(input: unknown): Promise<R> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  const p = publicoSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, name, form } = p.data;
  const db = admin();
  let erro: string | null = null;
  let alvo = id;
  if (id) {
    const { data: antes } = await db.from("presets").select("data").eq("id", id).eq("kind", "targeting").maybeSingle();
    if (!antes) return { ok: false, error: "Público não encontrado." };
    const { error } = await db.from("presets").update({ name, data: mesclar(antes.data as Record<string, unknown>, form) }).eq("id", id).eq("kind", "targeting");
    if (error) erro = "Não foi possível salvar o público.";
  } else {
    const { data, error } = await db.from("presets").insert({ kind: "targeting", name, data: mesclar(null, form), created_by: me.userId }).select("id").single();
    alvo = data?.id;
    if (error) erro = "Não foi possível salvar o público.";
  }
  await logActivity({ action: id ? "publico.editar" : "publico.criar", targetType: "preset", targetId: alvo, result: erro ? "erro" : "ok", detail: { name } });
  if (erro) return { ok: false, error: erro };
  revalidatePath("/publicos");
  return { ok: true };
}

export async function excluirPublico(id: string): Promise<R> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Público inválido." };
  const db = admin();
  const { data: antes } = await db.from("presets").select("name").eq("id", id).eq("kind", "targeting").maybeSingle();
  if (!antes) return { ok: false, error: "Público não encontrado." };
  const { error } = await db.from("presets").delete().eq("id", id).eq("kind", "targeting");
  await logActivity({ action: "publico.excluir", targetType: "preset", targetId: id, result: error ? "erro" : "ok", detail: { name: antes.name } });
  if (error) return { ok: false, error: "Não foi possível excluir." };
  revalidatePath("/publicos");
  return { ok: true };
}

// Duplicar da referência: mesma segmentação com o nome "{nome} (Cópia)"
export async function duplicarPublico(id: string): Promise<R> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Público inválido." };
  const db = admin();
  const { data: antes } = await db.from("presets").select("name, data").eq("id", id).eq("kind", "targeting").maybeSingle();
  if (!antes) return { ok: false, error: "Público não encontrado." };
  const name = `${antes.name} (Cópia)`;
  const { data, error } = await db.from("presets").insert({ kind: "targeting", name, data: antes.data, created_by: me.userId }).select("id").single();
  await logActivity({ action: "publico.duplicar", targetType: "preset", targetId: data?.id ?? id, result: error ? "erro" : "ok", detail: { name } });
  if (error) return { ok: false, error: "Não foi possível duplicar o público." };
  revalidatePath("/publicos");
  return { ok: true };
}
