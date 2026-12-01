"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { requireMember } from "@/lib/auth/require-member";
import { admin } from "@/lib/supabase/admin";

type Res = { ok: true; apagadas: number } | { ok: false; error: string };

// "Deletar Todas": tira as páginas guardadas dos perfis escolhidos (só no AdsForge, sem chamar a Meta).
// Nada referencia pages por chave; o próximo Buscar via API traz de volta as que o perfil ainda acessa
export async function apagarPaginas(connectionIds: string[]): Promise<Res> {
  const m = await requireMember();
  if (m.role !== "dono") return { ok: false, error: "Sem permissão" };
  const ids = z.array(z.uuid()).min(1).max(500).safeParse(connectionIds);
  if (!ids.success) return { ok: false, error: "Perfis inválidos." };
  const { error, count } = await admin().from("pages").delete({ count: "exact" }).in("connection_id", ids.data);
  await logActivity({ action: "paginas.apagar", targetType: "connection", result: error ? "erro" : "ok", detail: { perfis: ids.data.length, apagadas: count ?? 0 } });
  if (error) return { ok: false, error: "Não foi possível remover as páginas." };
  revalidatePath("/paginas");
  return { ok: true, apagadas: count ?? 0 };
}
