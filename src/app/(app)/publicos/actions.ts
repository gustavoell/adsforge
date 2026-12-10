"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { mergeTargeting, audienceSchema } from "@/lib/audiences";
import { admin } from "@/lib/supabase/admin";

type R = { ok: true } | { ok: false; error: string };

// same rule as presets: owner and manager write; viewer is read-only
export async function saveAudience(input: unknown): Promise<R> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  const p = audienceSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Dados inválidos." };
  const { id, name, form } = p.data;
  const db = admin();
  let errorMessage: string | null = null;
  let targetId = id;
  if (id) {
    const { data: before } = await db.from("presets").select("data").eq("id", id).eq("kind", "targeting").maybeSingle();
    if (!before) return { ok: false, error: "Público não encontrado." };
    const { error } = await db.from("presets").update({ name, data: mergeTargeting(before.data as Record<string, unknown>, form) }).eq("id", id).eq("kind", "targeting");
    if (error) errorMessage = "Não foi possível salvar o público.";
  } else {
    const { data, error } = await db.from("presets").insert({ kind: "targeting", name, data: mergeTargeting(null, form), created_by: me.userId }).select("id").single();
    targetId = data?.id;
    if (error) errorMessage = "Não foi possível salvar o público.";
  }
  await logActivity({ action: id ? "publico.editar" : "publico.criar", targetType: "preset", targetId, result: errorMessage ? "erro" : "ok", detail: { name } });
  if (errorMessage) return { ok: false, error: errorMessage };
  revalidatePath("/publicos");
  return { ok: true };
}

export async function deleteAudience(id: string): Promise<R> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Público inválido." };
  const db = admin();
  const { data: before } = await db.from("presets").select("name").eq("id", id).eq("kind", "targeting").maybeSingle();
  if (!before) return { ok: false, error: "Público não encontrado." };
  const { error } = await db.from("presets").delete().eq("id", id).eq("kind", "targeting");
  await logActivity({ action: "publico.excluir", targetType: "preset", targetId: id, result: error ? "erro" : "ok", detail: { name: before.name } });
  if (error) return { ok: false, error: "Não foi possível excluir." };
  revalidatePath("/publicos");
  return { ok: true };
}

// reference Duplicate: same targeting with the name "{nome} (Cópia)"
export async function duplicateAudience(id: string): Promise<R> {
  const me = await requireMember();
  if (me.role === "visualizador") return { ok: false, error: "Você não tem permissão para esta ação." };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Público inválido." };
  const db = admin();
  const { data: before } = await db.from("presets").select("name, data").eq("id", id).eq("kind", "targeting").maybeSingle();
  if (!before) return { ok: false, error: "Público não encontrado." };
  const name = `${before.name} (Cópia)`;
  const { data, error } = await db.from("presets").insert({ kind: "targeting", name, data: before.data, created_by: me.userId }).select("id").single();
  await logActivity({ action: "publico.duplicar", targetType: "preset", targetId: data?.id ?? id, result: error ? "erro" : "ok", detail: { name } });
  if (error) return { ok: false, error: "Não foi possível duplicar o público." };
  revalidatePath("/publicos");
  return { ok: true };
}
