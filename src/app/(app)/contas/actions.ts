"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { admin } from "@/lib/supabase/admin";

// dado organizacional: só o dono edita, reconferido no servidor
async function requireDono() {
  const m = await requireMember();
  if (m.role !== "dono") throw new Error("Sem permissão");
  return m;
}

const schema = z.object({
  id: z.uuid(),
  nickname: z.string().trim().max(80).optional(),
  archived: z.enum(["true", "false"]).optional(),
  ownership: z.enum(["propria", "cliente", "indefinida"]).optional(),
});

export async function editarConta(fd: FormData) {
  await requireDono();
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return;
  const { id, nickname, archived, ownership } = p.data;
  const patch: Record<string, unknown> = {};
  if (nickname !== undefined) patch.nickname = nickname || null;
  if (archived) patch.archived = archived === "true";
  if (ownership) patch.ownership = ownership;
  if (!Object.keys(patch).length) return;
  const { error } = await admin().from("ad_accounts").update(patch).eq("id", id);
  await logActivity({ action: "conta.editar", targetType: "ad_account", targetId: id, result: error ? "erro" : "ok", detail: patch });
  revalidatePath("/contas");
}
